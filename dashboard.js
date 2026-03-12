/**
 * MacroDesk — dashboard.js
 * Supports: rich text macro bodies, dynamic category CRUD
 */

// ── STATE ─────────────────────────────────────────────────────────────────
// URL regex defined at top-level so it's available before DOMContentLoaded fires
const URL_REGEX = /(?:https?:\/\/|www\.)\S+[^\s<>"'.,:;!?)']/g;
let macros = [];
let categories = [];
let editingId = null;
let currentFilter = 'all';
let currentSearch = '';
let viewMode = 'grid';

const COLOR_PALETTE = [
  '#a78bfa','#ffd147','#47ffe8','#fb923c',
  '#60a5fa','#f472b6','#34d399','#f87171','#a3e635','#c084fc'
];

const DEFAULT_CATEGORIES = [
  { id: 'cat_general',    name: 'General',    color: '#a78bfa' },
  { id: 'cat_billing',    name: 'Billing',    color: '#ffd147' },
  { id: 'cat_technical',  name: 'Technical',  color: '#47ffe8' },
  { id: 'cat_onboarding', name: 'Onboarding', color: '#fb923c' },
];

// ── BOOT ──────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.local.get(['macros_v2', 'categories_v1'], (result) => {
    // Seed categories if missing OR empty
    categories = (result.categories_v1 && result.categories_v1.length > 0)
      ? result.categories_v1
      : DEFAULT_CATEGORIES;

    // Seed sample macros if missing OR empty
    macros = (result.macros_v2 && result.macros_v2.length > 0)
      ? result.macros_v2
      : getSampleMacros();

    // Persist seeds so they survive page reload
    if (!result.categories_v1 || result.categories_v1.length === 0) {
      chrome.storage.local.set({ categories_v1: categories });
    }
    if (!result.macros_v2 || result.macros_v2.length === 0) {
      chrome.storage.local.set({ macros_v2: macros });
    }

    renderSidebar();
    renderCategorySelect();
    updateStats();
    render();
  });

  // Live storage updates (e.g. popup inserts a macro use count)
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.macros_v2)     macros     = changes.macros_v2.newValue     || [];
    if (changes.categories_v1) categories = changes.categories_v1.newValue || [];
    renderSidebar();
    renderCategorySelect();
    updateStats();
    render();
  });

  // ── EVENT LISTENERS ────────────────────────────────────────────────────
  document.getElementById('btn-new-macro').addEventListener('click', openModal);
  document.getElementById('search-input').addEventListener('input', (e) => {
    currentSearch = e.target.value; render();
  });
  document.getElementById('btn-export').addEventListener('click', exportMacros);
  document.getElementById('import-input').addEventListener('change', importMacros);
  document.getElementById('modal-close-btn').addEventListener('click', closeModal);
  document.getElementById('modal-cancel-btn').addEventListener('click', closeModal);
  document.getElementById('modal-save-btn').addEventListener('click', saveMacro);
  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
  document.querySelectorAll('.view-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      viewMode = btn.dataset.view;
      document.getElementById('grid-btn').classList.toggle('active', viewMode === 'grid');
      document.getElementById('list-btn').classList.toggle('active', viewMode === 'list');
      render();
    });
  });

  // Category add
  document.getElementById('cat-add-btn').addEventListener('click', addCategory);
  document.getElementById('cat-add-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') addCategory();
  });

  // Rich text toolbar
  document.getElementById('rte-bold').addEventListener('click',      () => document.execCommand('bold'));
  document.getElementById('rte-italic').addEventListener('click',    () => document.execCommand('italic'));
  document.getElementById('rte-underline').addEventListener('click', () => document.execCommand('underline'));
  document.getElementById('rte-ul').addEventListener('click',        () => document.execCommand('insertUnorderedList'));
  document.getElementById('rte-ol').addEventListener('click',        () => document.execCommand('insertOrderedList'));
  document.getElementById('rte-clear').addEventListener('click', () => document.execCommand('removeFormat'));
  document.getElementById('rte-link').addEventListener('click', () => {
    const url = prompt('Enter URL (e.g. https://example.com):');
    if (url) document.execCommand('createLink', false, url.trim());
  });

  // ── AUTO-LINK DETECTION ────────────────────────────────────────────────
  // When user pastes into the RTE, detect bare URLs and wrap them as <a> tags
  const rteEl = document.getElementById('field-body');

  rteEl.addEventListener('paste', (e) => {
    // Get clipboard as plain text
    const plain = e.clipboardData?.getData('text/plain') || '';
    const html  = e.clipboardData?.getData('text/html')  || '';

    // If pasted content already has <a> tags, let browser handle it natively
    if (/<a\s/i.test(html)) return;

    // If plain text contains URLs, intercept and convert them
    if (URL_REGEX.test(plain)) {
      e.preventDefault();
      const linked = plain.replace(URL_REGEX, (url) => {
        const href = url.startsWith('http') ? url : 'https://' + url;
        return `<a href="${escHtml(href)}" data-auto-link="1" target="_blank">${escHtml(url)}</a>`;
      });
      // Preserve line breaks
      const htmlToInsert = linked.replace(/\n/g, '<br>');
      document.execCommand('insertHTML', false, htmlToInsert);
    }
  });

  // Also scan on input (catches typed URLs after spacebar/enter)
  let linkScanTimer;
  rteEl.addEventListener('input', () => {
    clearTimeout(linkScanTimer);
    linkScanTimer = setTimeout(() => autoLinkOnType(rteEl), 600);
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault(); document.getElementById('search-input').focus();
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'n') {
      e.preventDefault(); openModal();
    }
    if (e.key === 'Escape') closeModal();
  });
});

// ── PERSIST ───────────────────────────────────────────────────────────────
function persistMacros() {
  chrome.storage.local.set({ macros_v2: macros });
  updateStats();
}

function persistCategories() {
  chrome.storage.local.set({ categories_v1: categories });
}

// ── CATEGORY CRUD ─────────────────────────────────────────────────────────
function addCategory() {
  const input = document.getElementById('cat-add-input');
  const name = input.value.trim();
  if (!name) return;

  if (categories.find(c => c.name.toLowerCase() === name.toLowerCase())) {
    showToast('⚠', 'Category already exists', true); return;
  }

  const usedColors = categories.map(c => c.color);
  const color = COLOR_PALETTE.find(c => !usedColors.includes(c)) || COLOR_PALETTE[categories.length % COLOR_PALETTE.length];

  categories.push({ id: 'cat_' + Date.now(), name, color });
  persistCategories();
  renderSidebar();
  renderCategorySelect();
  input.value = '';
  showToast('✓', `Category "${name}" added`);
}

function deleteCategory(id) {
  const cat = categories.find(c => c.id === id);
  if (!cat) return;

  const inUse = macros.filter(m => m.category === cat.name).length;
  if (inUse > 0) {
    if (!confirm(`"${cat.name}" is used by ${inUse} macro(s). They will move to "General". Continue?`)) return;
    macros.forEach(m => { if (m.category === cat.name) m.category = 'General'; });
    persistMacros();
  } else {
    if (!confirm(`Delete category "${cat.name}"?`)) return;
  }

  categories = categories.filter(c => c.id !== id);
  persistCategories();
  if (currentFilter === cat.name) {
    currentFilter = 'all';
    document.getElementById('section-label').textContent = 'All Macros';
  }
  renderSidebar();
  renderCategorySelect();
  render();
  showToast('🗑', `Category deleted`);
}

// ── SIDEBAR ───────────────────────────────────────────────────────────────
function renderSidebar() {
  const list = document.getElementById('cat-nav-list');
  const allCount = macros.length;

  let html = `
    <div class="nav-item ${currentFilter === 'all' ? 'active' : ''}" data-filter="all">
      <span>◈</span> All Macros
      <span class="count" id="count-all">${allCount}</span>
    </div>`;

  categories.forEach(cat => {
    const count = macros.filter(m => m.category === cat.name).length;
    const isActive = currentFilter === cat.name;
    const isDefault = DEFAULT_CATEGORIES.some(d => d.id === cat.id);
    html += `
      <div class="nav-item ${isActive ? 'active' : ''}" data-filter="${escHtml(cat.name)}">
        <span class="category-dot" style="background:${cat.color}"></span>
        ${escHtml(cat.name)}
        <span class="count">${count}</span>
        ${!isDefault ? `<button class="cat-del-btn" data-cat-id="${cat.id}" title="Delete category">✕</button>` : ''}
      </div>`;
  });

  list.innerHTML = html;

  // Attach nav click listeners
  list.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      if (e.target.classList.contains('cat-del-btn')) return;
      currentFilter = item.dataset.filter;
      list.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
      item.classList.add('active');
      document.getElementById('section-label').textContent =
        currentFilter === 'all' ? 'All Macros' : currentFilter + ' Macros';
      render();
    });
  });

  // Attach delete listeners
  list.querySelectorAll('.cat-del-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteCategory(btn.dataset.catId);
    });
  });
}

// ── CATEGORY SELECT (in modal) ────────────────────────────────────────────
function renderCategorySelect(selectedValue) {
  const sel = document.getElementById('field-category');
  sel.innerHTML = categories.map(cat =>
    `<option value="${escHtml(cat.name)}" ${cat.name === selectedValue ? 'selected' : ''}>${escHtml(cat.name)}</option>`
  ).join('');
}

// ── RENDER MACROS ─────────────────────────────────────────────────────────
function render() {
  const container = document.getElementById('macros-container');

  const filtered = macros.filter(m => {
    const matchCat = currentFilter === 'all' || m.category === currentFilter;
    const q = currentSearch.toLowerCase();
    const matchSearch = !q ||
      m.name.toLowerCase().includes(q) ||
      m.shortcut.toLowerCase().includes(q) ||
      (m.bodyText || '').toLowerCase().includes(q) ||
      (m.tags || []).join(' ').toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  container.className = viewMode === 'grid' ? 'macros-grid' : 'macros-list';

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📭</div>
        <div class="empty-title">No macros found</div>
        <div class="empty-sub">Try a different search or click "+ New Macro".</div>
      </div>`;
    return;
  }

  const catColorMap = {};
  categories.forEach(c => { catColorMap[c.name] = c.color; });

  if (viewMode === 'grid') {
    container.innerHTML = filtered.map((m, i) => {
      const color = catColorMap[m.category] || '#a78bfa';
      // Show plain text preview (strip HTML tags)
      const preview = (m.bodyText || stripHtml(m.body || '')).substring(0, 200);
      return `
        <div class="macro-card" data-id="${escHtml(m.id)}" style="animation-delay:${i*40}ms">
          <div class="copy-flash" id="flash-${escHtml(m.id)}"></div>
          <div class="macro-card-header">
            <div class="macro-title">${escHtml(m.name)}</div>
            <span class="macro-shortcut">${escHtml(m.shortcut)}</span>
          </div>
          <div class="macro-preview">${escHtml(preview)}</div>
          <div class="macro-footer">
            <div class="macro-tags">
              <span class="tag" style="background:${hexToRgba(color,0.15)};color:${color}">${escHtml(m.category||'General')}</span>
              ${(m.tags||[]).slice(0,2).map(t=>`<span style="font-size:10px;color:var(--text-muted);padding:2px 6px;background:var(--surface2);border-radius:4px;">${escHtml(t)}</span>`).join('')}
            </div>
            <div style="display:flex;align-items:center;gap:10px;">
              <span class="use-count">▶ ${m.uses||0}</span>
              <div class="macro-actions">
                <button class="action-btn edit-btn" data-id="${escHtml(m.id)}" title="Edit">✎</button>
                <button class="action-btn danger delete-btn" data-id="${escHtml(m.id)}" title="Delete">🗑</button>
              </div>
            </div>
          </div>
        </div>`;
    }).join('');
  } else {
    container.innerHTML = filtered.map((m, i) => {
      const color = catColorMap[m.category] || '#a78bfa';
      const preview = (m.bodyText || stripHtml(m.body || '')).substring(0, 120);
      return `
        <div class="macro-list-item" data-id="${escHtml(m.id)}" style="animation-delay:${i*30}ms">
          <span class="macro-shortcut" style="flex-shrink:0">${escHtml(m.shortcut)}</span>
          <span class="list-title">${escHtml(m.name)}</span>
          <span class="tag" style="flex-shrink:0;background:${hexToRgba(color,0.15)};color:${color}">${escHtml(m.category||'General')}</span>
          <span class="list-preview">${escHtml(preview)}</span>
          <span class="use-count" style="flex-shrink:0">▶ ${m.uses||0}</span>
          <div class="list-actions">
            <button class="action-btn edit-btn" data-id="${escHtml(m.id)}" title="Edit">✎</button>
            <button class="action-btn danger delete-btn" data-id="${escHtml(m.id)}" title="Delete">🗑</button>
          </div>
        </div>`;
    }).join('');
  }

  // Wire card clicks
  container.querySelectorAll('.macro-card, .macro-list-item').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.macro-actions') || e.target.closest('.list-actions')) return;
      copyMacro(card.dataset.id);
    });
  });
  container.querySelectorAll('.edit-btn').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); editMacro(btn.dataset.id); });
  });
  container.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); deleteMacro(btn.dataset.id); });
  });
}

// ── STATS ─────────────────────────────────────────────────────────────────
function updateStats() {
  document.getElementById('stat-total').textContent = macros.length;
  document.getElementById('stat-used').textContent  = macros.reduce((s, m) => s + (m.uses||0), 0);

  const cats = {};
  macros.forEach(m => { cats[m.category||'General'] = (cats[m.category||'General']||0)+1; });
  const topCat = Object.entries(cats).sort((a,b) => b[1]-a[1])[0];
  document.getElementById('stat-top').textContent = topCat ? topCat[0].slice(0,4) : '—';

  if (macros.length > 0) {
    const newest = [...macros].sort((a,b) => new Date(b.created)-new Date(a.created))[0];
    document.getElementById('stat-recent').textContent =
      new Date(newest.created).toLocaleDateString('en',{month:'short',day:'numeric'});
  }

  document.getElementById('macro-count-badge').innerHTML = `<strong>${macros.length}</strong> macros saved`;
}

// ── ACTIONS ───────────────────────────────────────────────────────────────
function copyMacro(id) {
  const m = macros.find(x => x.id === id);
  if (!m) return;
  // Copy plain text to clipboard
  const plainText = m.bodyText || stripHtml(m.body || '');
  navigator.clipboard.writeText(plainText).then(() => {
    m.uses = (m.uses||0)+1;
    persistMacros(); render();
    const flash = document.getElementById('flash-' + id);
    if (flash) { flash.classList.add('active'); setTimeout(() => flash.classList.remove('active'), 300); }
    showToast('✓', `"${m.name}" copied!`);
  }).catch(() => showToast('⚠', 'Clipboard access denied', true));
}

function deleteMacro(id) {
  if (!confirm('Delete this macro? This cannot be undone.')) return;
  macros = macros.filter(m => m.id !== id);
  persistMacros(); render();
  showToast('🗑', 'Macro deleted');
}

function editMacro(id) {
  const m = macros.find(x => x.id === id);
  if (!m) return;
  editingId = id;
  document.getElementById('modal-title').textContent = 'Edit Macro';
  document.getElementById('field-name').value     = m.name;
  document.getElementById('field-shortcut').value = m.shortcut;
  document.getElementById('field-tags').value     = (m.tags||[]).join(', ');
  // Rich text: set innerHTML
  document.getElementById('field-body').innerHTML = m.body || '';
  renderCategorySelect(m.category);
  openModal();
}

function saveMacro() {
  const name     = document.getElementById('field-name').value.trim();
  const shortcut = document.getElementById('field-shortcut').value.trim();
  const bodyEl   = document.getElementById('field-body');
  const bodyHtml = bodyEl.innerHTML.trim();
  const bodyText = bodyEl.innerText.trim(); // plain text version for search/preview
  const category = document.getElementById('field-category').value;
  const tags     = document.getElementById('field-tags').value.split(',').map(t=>t.trim()).filter(Boolean);

  if (!name || !shortcut || !bodyHtml || bodyHtml === '<br>') {
    showToast('⚠', 'Please fill in all required fields', true); return;
  }

  if (editingId) {
    const idx = macros.findIndex(m => m.id === editingId);
    macros[idx] = { ...macros[idx], name, shortcut, category, body: bodyHtml, bodyText, tags };
    showToast('✓', 'Macro updated!');
  } else {
    macros.push({ id: 'macro_'+Date.now(), name, shortcut, category, body: bodyHtml, bodyText, tags, uses: 0, created: new Date().toISOString() });
    showToast('✓', 'Macro saved!');
  }

  persistMacros(); render(); closeModal();
}

// ── MODAL ─────────────────────────────────────────────────────────────────
function openModal() { document.getElementById('modal-overlay').classList.add('open'); }

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('open');
  editingId = null;
  document.getElementById('modal-title').textContent   = 'New Macro';
  document.getElementById('field-name').value          = '';
  document.getElementById('field-shortcut').value      = '';
  document.getElementById('field-body').innerHTML      = '';
  document.getElementById('field-tags').value          = '';
  renderCategorySelect();
}

// ── EXPORT / IMPORT ───────────────────────────────────────────────────────
function exportMacros() {
  const blob = new Blob([JSON.stringify(macros, null, 2)], {type:'application/json'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'macros-export.json'; a.click();
  showToast('↓', 'Macros exported!');
}

function importMacros(e) {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    try {
      const imported = JSON.parse(ev.target.result);
      if (!Array.isArray(imported)) throw new Error();
      const existing = new Set(macros.map(m => m.id));
      const newOnes = imported.filter(m => !existing.has(m.id));
      // Backfill bodyText for imported macros that only have body HTML
      newOnes.forEach(m => { if (!m.bodyText && m.body) m.bodyText = stripHtml(m.body); });
      macros = [...macros, ...newOnes];
      persistMacros(); render();
      showToast('↑', `${newOnes.length} macros imported!`);
    } catch { showToast('⚠', 'Invalid file format', true); }
  };
  reader.readAsText(file); e.target.value = '';
}

// ── TOAST ─────────────────────────────────────────────────────────────────
let toastTimeout;
function showToast(icon, msg, isError = false) {
  const t = document.getElementById('toast');
  document.getElementById('toast-icon').textContent = icon;
  document.getElementById('toast-msg').textContent  = msg;
  t.style.borderColor = isError ? 'rgba(255,71,87,0.4)' : 'rgba(232,255,71,0.3)';
  t.style.color       = isError ? 'var(--danger)' : 'var(--accent)';
  t.classList.add('show');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => t.classList.remove('show'), 2500);
}

// ── SAMPLE DATA ──────────────────────────────────────────────────────────
function getSampleMacros() {
  return [
    {
      id: 'sample_1',
      name: 'Refund Approved',
      shortcut: 'refund-ok',
      category: 'Billing',
      body: `<p>Hi {{customer_name}},</p><p>Great news! Your refund of <strong>{{amount}}</strong> has been approved and will be processed within <strong>3-5 business days</strong> back to your original payment method.</p><p>Please don't hesitate to reach out if you have any questions.</p><p>Best regards,<br>{{agent_name}}</p>`,
      bodyText: `Hi {{customer_name}},\n\nGreat news! Your refund of {{amount}} has been approved and will be processed within 3-5 business days back to your original payment method.\n\nPlease don't hesitate to reach out if you have any questions.\n\nBest regards,\n{{agent_name}}`,
      tags: ['refund', 'billing', 'approved'],
      uses: 0,
      created: new Date().toISOString()
    },
    {
      id: 'sample_2',
      name: 'Password Reset Help',
      shortcut: 'pwd-reset',
      category: 'Technical',
      body: `<p>Hi {{customer_name}},</p><p>I can help you reset your password! Please follow these steps:</p><ol><li>Go to our login page</li><li>Click <strong>"Forgot Password"</strong></li><li>Enter your email address</li><li>Check your inbox for the reset link (valid for 24 hours)</li></ol><p>If you don't receive the email, please check your spam folder.</p><p>Best,<br>{{agent_name}}</p>`,
      bodyText: `Hi {{customer_name}},\n\nI can help you reset your password!\n\n1. Go to our login page\n2. Click Forgot Password\n3. Enter your email address\n4. Check your inbox for the reset link\n\nBest,\n{{agent_name}}`,
      tags: ['password', 'technical', 'account'],
      uses: 0,
      created: new Date().toISOString()
    },
    {
      id: 'sample_3',
      name: 'Welcome Onboarding',
      shortcut: 'welcome',
      category: 'Onboarding',
      body: `<p>Hi {{customer_name}},</p><p>Welcome aboard! 🎉 We're so excited to have you with us.</p><p>Here's how to get started:</p><ul><li>Complete your profile setup</li><li>Explore our <strong>getting started guide</strong></li><li>Join our community forum</li></ul><p>Our support team is available 24/7 if you need anything at all.</p><p>Welcome to the family!<br>{{agent_name}}</p>`,
      bodyText: `Hi {{customer_name}},\n\nWelcome aboard! We are so excited to have you with us.\n\nHere is how to get started:\n- Complete your profile setup\n- Explore our getting started guide\n- Join our community forum\n\nWelcome to the family!\n{{agent_name}}`,
      tags: ['welcome', 'new user', 'onboarding'],
      uses: 0,
      created: new Date().toISOString()
    },
    {
      id: 'sample_4',
      name: 'Escalation Acknowledgment',
      shortcut: 'escalate-ack',
      category: 'General',
      body: `<p>Hi {{customer_name}},</p><p>Thank you for your patience. I completely understand your frustration and want to assure you that this matter is being <strong>escalated to our senior support team</strong>.</p><p>A specialist will contact you within <strong>{{timeframe}}</strong> via {{contact_method}}.</p><p>Reference number: <strong>{{ticket_id}}</strong></p><p>We sincerely apologize for the inconvenience.</p><p>Best regards,<br>{{agent_name}}</p>`,
      bodyText: `Hi {{customer_name}},\n\nThank you for your patience. This matter is being escalated to our senior support team.\n\nA specialist will contact you within {{timeframe}}.\n\nReference: {{ticket_id}}\n\nBest regards,\n{{agent_name}}`,
      tags: ['escalation', 'priority', 'senior support'],
      uses: 0,
      created: new Date().toISOString()
    }
  ];
}

// ── URL AUTO-LINK HELPERS ────────────────────────────────────────────────

// After typing a space or Enter, check if the previous word was a URL and linkify it
function autoLinkOnType(el) {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;

  const range = sel.getRangeAt(0);
  const node  = range.startContainer;
  if (node.nodeType !== Node.TEXT_NODE) return;

  const text   = node.textContent;
  const offset = range.startOffset;

  // Look at the word just before cursor (ended by space or newline)
  const before = text.substring(0, offset);
  const match  = before.match(/(?:https?:\/\/|www\.)[^\s]+$/);
  if (!match) return;

  const url       = match[0];
  const urlStart  = offset - url.length;
  const href      = url.startsWith('http') ? url : 'https://' + url;

  // Replace just that URL text node segment with an <a> tag
  const urlRange = document.createRange();
  urlRange.setStart(node, urlStart);
  urlRange.setEnd(node, urlStart + url.length);

  const anchor = document.createElement('a');
  anchor.href            = href;
  anchor.textContent     = url;
  anchor.target          = '_blank';
  anchor.dataset.autoLink = '1';

  urlRange.deleteContents();
  urlRange.insertNode(anchor);

  // Move cursor after the link
  const afterRange = document.createRange();
  afterRange.setStartAfter(anchor);
  afterRange.collapse(true);
  sel.removeAllRanges();
  sel.addRange(afterRange);
}

// ── UTILS ─────────────────────────────────────────────────────────────────
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function stripHtml(html) {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  return tmp.innerText || tmp.textContent || '';
}

function hexToRgba(hex, alpha) {
  const r = parseInt(hex.slice(1,3),16);
  const g = parseInt(hex.slice(3,5),16);
  const b = parseInt(hex.slice(5,7),16);
  return `rgba(${r},${g},${b},${alpha})`;
}
