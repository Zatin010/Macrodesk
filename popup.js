// MacroDesk - popup.js
// All JS extracted from popup.html to comply with MV3 CSP (no inline scripts allowed)

let allMacros = [];
let currentCategory = 'all';
let isOnZendesk = false;

let CAT_COLORS = {
  General: '#a78bfa',
  Billing: '#ffd147',
  Technical: '#47ffe8',
  Onboarding: '#fb923c'
};

// ── INIT ────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {

  // Load macros and categories from chrome.storage.local
  chrome.storage.local.get(['macros_v2', 'categories_v1'], (result) => {
    allMacros = result.macros_v2 || [];
    const cats = result.categories_v1 || [];
    // Rebuild color map from storage
    CAT_COLORS = {};
    cats.forEach(c => { CAT_COLORS[c.name] = c.color; });
    renderCategoryButtons(cats);
    renderMacros();
  });

  // Detect if current tab is Zendesk
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const url = tabs[0]?.url || '';
    isOnZendesk = url.includes('zendesk.com');

    const warning = document.getElementById('zendesk-warning');
    const dot = document.getElementById('status-dot');

    warning.style.display = isOnZendesk ? 'none' : 'block';
    dot.style.background = isOnZendesk ? '#47ffe8' : '#6b6b85';
    dot.style.boxShadow = isOnZendesk ? '0 0 6px #47ffe8' : 'none';
    dot.title = isOnZendesk ? 'Connected to Zendesk' : 'Not on Zendesk';

    // Re-render so Insert/Copy label is correct
    renderMacros();
  });

  // Search input
  document.getElementById('search').addEventListener('input', renderMacros);

  // Category buttons are rendered dynamically by renderCategoryButtons()

  // Open dashboard options page
  document.getElementById('open-app-link').addEventListener('click', (e) => {
    e.preventDefault();
    chrome.runtime.openOptionsPage();
  });

});

// ── RENDER CATEGORY BUTTONS ──────────────────────────────
function renderCategoryButtons(cats) {
  const filter = document.getElementById('cat-filter');
  // Keep the "All" button, replace the rest
  filter.innerHTML = '<button class="cat-btn active" data-cat="all">All</button>';
  cats.forEach(cat => {
    const btn = document.createElement('button');
    btn.className = 'cat-btn';
    btn.dataset.cat = cat.name;
    btn.textContent = cat.name;
    filter.appendChild(btn);
  });
  // Re-attach click listeners
  filter.querySelectorAll('.cat-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      currentCategory = btn.dataset.cat;
      filter.querySelectorAll('.cat-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      renderMacros();
    });
  });
}

// ── RENDER ───────────────────────────────────────────────

function renderMacros() {
  const query = document.getElementById('search').value.toLowerCase();
  const container = document.getElementById('macros-list');

  const filtered = allMacros.filter(m => {
    const matchCat = currentCategory === 'all' || m.category === currentCategory;
    const matchQ = !query ||
      m.name.toLowerCase().includes(query) ||
      m.shortcut.toLowerCase().includes(query) ||
      m.body.toLowerCase().includes(query);
    return matchCat && matchQ;
  });

  document.getElementById('macro-count-footer').textContent =
    `${filtered.length} macro${filtered.length !== 1 ? 's' : ''}`;

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="icon">📭</div>
        <p>No macros found.<br>Open MacroDesk to create one.</p>
      </div>`;
    return;
  }

  container.innerHTML = filtered.map(m => {
    const color = CAT_COLORS[m.category] || '#a78bfa';
    const name = query ? highlight(m.name, query) : escHtml(m.name);
    const preview = query
      ? highlight(m.body.substring(0, 100), query)
      : escHtml(m.body.substring(0, 100));
    const btnLabel = isOnZendesk ? '↳ Insert' : '⎘ Copy';

    return `
      <div class="macro-item" data-id="${escHtml(m.id)}">
        <div class="tag-dot" style="background:${color}"></div>
        <div class="macro-info">
          <div class="macro-name">${name}</div>
          <div class="macro-shortcut-badge">${escHtml(m.shortcut)}</div>
          <div class="macro-preview">${preview}...</div>
        </div>
        <button class="insert-btn" data-id="${escHtml(m.id)}">${btnLabel}</button>
      </div>`;
  }).join('');

  // Attach insert button listeners AFTER rendering (no inline onclick)
  container.querySelectorAll('.insert-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      insertMacro(btn.dataset.id);
    });
  });
}

// ── INSERT / COPY ─────────────────────────────────────────

function insertMacro(id) {
  const macro = allMacros.find(m => m.id === id);
  if (!macro) return;

  // Increment use count and persist
  macro.uses = (macro.uses || 0) + 1;
  chrome.storage.local.set({ macros_v2: allMacros });

  if (isOnZendesk) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      chrome.tabs.sendMessage(
        tabs[0].id,
        { action: 'INSERT_MACRO', text: macro.body },
        (response) => {
          if (chrome.runtime.lastError || !response?.success) {
            copyToClipboard(macro.body);
            showToast('⎘ Copied — paste manually');
          } else {
            showToast('✓ Inserted into Zendesk!');
          }
        }
      );
    });
  } else {
    copyToClipboard(macro.body);
    showToast('⎘ Copied to clipboard!');
  }
}

function copyToClipboard(text) {
  navigator.clipboard.writeText(text).catch(() => {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  });
}

// ── UTILS ─────────────────────────────────────────────────

function highlight(text, query) {
  const escaped = escHtml(text);
  const safe = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return escaped.replace(new RegExp(`(${safe})`, 'gi'), '<mark>$1</mark>');
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let toastTimer;
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2000);
}
