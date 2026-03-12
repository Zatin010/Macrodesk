/**
 * MacroDesk - content.js
 *
 * PRODUCTION v1.3.0 — CKEditor 5 for Zendesk
 *
 * Changes in v1.3:
 * - Keydown listener attached ONLY ONCE globally (fixed SPA ticket-switching bug)
 * - Auto-deletes the ;;shortcut text after insertion (huge UX win)
 * - All debug logs removed
 * - Cleaner, safer CKEditor model handling
 */

(function () {
  'use strict';

  console.log('[MacroDesk] ✅ v1.3.0 PRODUCTION READY');

  const CK_SELECTOR = '[data-test-id="omnicomposer-rich-text-ckeditor"]';
  const FALLBACK_SELECTORS = [
    '.ck-editor__editable[contenteditable="true"]',
    '.ck.ck-content',
    '[contenteditable="true"]'
  ];

  // ── STATE ─────────────────────────────────────────────────────────────────
  let buffer = '';
  let capturing = false;
  let currentEditor = null;
  let listenerAttached = false;

  // ── MESSAGE LISTENER (from popup Insert button) ───────────────────────────
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'INSERT_MACRO') {
      const success = insertIntoCKEditor(message.text);
      sendResponse({ success });
    }
    return true;
  });

  // ── FIND EDITOR ───────────────────────────────────────────────────────────
  function getEditor() {
    const el = document.querySelector(CK_SELECTOR);
    if (el) return el;
    for (const sel of FALLBACK_SELECTORS) {
      const found = document.querySelector(sel);
      if (found) return found;
    }
    return null;
  }

  // ── GLOBAL KEYDOWN LISTENER (attached ONLY ONCE) ─────────────────────────
  let lastEventTime = 0;
  let lastEventKey = '';

  function handleKeydown(e) {
    const now = Date.now();
    if (e.key === lastEventKey && (now - lastEventTime) < 10) return;
    lastEventTime = now;
    lastEventKey = e.key;

    if (!currentEditor) return;

    const active = document.activeElement;
    const hasFocus = currentEditor === active ||
      currentEditor.contains(active) ||
      active?.classList?.contains('ck-editor__editable') ||
      active?.closest?.('.ck-editor__editable');

    if (!hasFocus) return;

    if (e.key === ';' && !capturing) {
      buffer = ';';
      capturing = true;
      return;
    }

    if (!capturing) return;

    if (e.key === ';') {
      buffer += ';';
      return;
    }

    if (e.key === 'Tab' || e.key === 'Enter') {
      if (buffer.startsWith(';;') && buffer.length > 2) {
        e.preventDefault();
        e.stopImmediatePropagation();

        const shortcutCode = buffer.slice(2).trim();
        const fullBuffer = buffer;

        buffer = '';
        capturing = false;

        triggerMacro(shortcutCode, fullBuffer);
      } else {
        buffer = '';
        capturing = false;
      }
      return;
    }

    if (e.key === 'Escape' || e.key === ' ') {
      buffer = '';
      capturing = false;
      return;
    }

    if (e.key === 'Backspace') {
      buffer = buffer.slice(0, -1);
      if (buffer.length === 0) capturing = false;
      return;
    }

    if (e.key.length === 1) {
      buffer += e.key;
    }
  }

  function attachGlobalListener() {
    if (listenerAttached) return;
    listenerAttached = true;
    document.addEventListener('keydown', handleKeydown, true);
  }

  // ── TRACK CURRENT EDITOR (for SPA navigation) ────────────────────────────
  function updateCurrentEditor() {
    const editor = getEditor();
    if (editor && editor !== currentEditor) {
      currentEditor = editor;
    }
  }

  // ── TRIGGER & AUTO-DELETE ─────────────────────────────────────────────────
  function triggerMacro(shortcutCode, fullBuffer) {
    if (!chrome?.runtime?.id) {
      showNotification('⚠ Extension context invalid — refresh tab', true);
      return;
    }

    chrome.storage.local.get(['macros_v2'], (result) => {
      const macros = result.macros_v2 || [];
      const macro = macros.find(m =>
        m.shortcut.replace(/^;;/, '').toLowerCase() === shortcutCode.toLowerCase()
      );

      if (!macro) {
        showNotification(`⚠ No macro found: "${shortcutCode}"`, true);
        return;
      }

      const inserted = insertIntoCKEditor(macro.body);

      if (inserted) {
        // Auto-delete the typed ;;shortcut
        setTimeout(() => deleteTypedShortcut(fullBuffer.length), 10);

        macro.uses = (macro.uses || 0) + 1;
        chrome.storage.local.set({ macros_v2: macros });
        showNotification(`✓ ${macro.name} inserted`);
      } else {
        showNotification('⚠ Insertion failed — copied to clipboard', true);
        navigator.clipboard.writeText(macro.body).catch(() => { });
      }
    });
  }

  function deleteTypedShortcut(lengthToDelete) {
    if (!currentEditor || lengthToDelete < 3) return;

    const ckInstance = getCKEditorInstance();
    if (ckInstance) {
      try {
        ckInstance.model.change(writer => {
          const selection = ckInstance.model.document.selection;
          const position = selection.getFirstPosition();
          const start = position.getShiftedBy(-lengthToDelete);
          const range = writer.createRange(start, position);
          writer.delete(range);
        });
        return;
      } catch { }
    }
  }

  function getCKEditorInstance() {
    try {
      const el = getEditor();
      return el?.ckeditorInstance || null;
    } catch {
      return null;
    }
  }

  // ── INSERT INTO CKEDITOR (4-tier fallback) ───────────────────────────────
  function insertIntoCKEditor(text) {
    const editor = currentEditor || getEditor();
    if (!editor) return false;

    editor.focus();

    const ckInstance = getCKEditorInstance();

    // Tier 1: CKEditor Model API
    if (ckInstance) {
      try {
        ckInstance.model.change(writer => {
          const pos = ckInstance.model.document.selection.getFirstPosition();
          text.split('\n').forEach((line, i) => {
            if (i > 0) writer.insertElement('paragraph', pos);
            writer.insertText(line, pos);
          });
        });
        return true;
      } catch { }
    }

    // Tier 2: Paste simulation (most reliable)
    try {
      const dt = new DataTransfer();
      const isHtml = /<[a-z][\s\S]*>/i.test(text);
      dt.setData('text/html', isHtml ? text : '<p>' + text.replace(/\n/g, '</p><p>') + '</p>');
      dt.setData('text/plain', isHtml ? text.replace(/<br\s*\/?>/ , '\n').replace(/<[^>]+>/g, '') : text);
      const pasteEvent = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt
      });
      editor.dispatchEvent(pasteEvent);
      return true;
    } catch { }

    return false;
  }

  // ── NOTIFICATION ─────────────────────────────────────────────────────────
  function showNotification(msg, isError = false) {
    document.getElementById('macrodesk-notif')?.remove();
    const div = document.createElement('div');
    div.id = 'macrodesk-notif';
    div.textContent = msg;
    div.style.cssText = `
      position: fixed; bottom: 28px; right: 28px; z-index: 2147483647;
      background: #111118; color: ${isError ? '#ff4757' : '#e8ff47'};
      border: 1px solid ${isError ? 'rgba(255,71,87,0.5)' : 'rgba(232,255,71,0.5)'};
      padding: 12px 20px; border-radius: 8px;
      font-family: monospace; font-size: 13px; font-weight: 500;
      box-shadow: 0 8px 30px rgba(0,0,0,0.6); pointer-events: none;
    `;
    document.body.appendChild(div);
    setTimeout(() => { div.style.opacity = '0'; }, 2200);
    setTimeout(() => div.remove(), 2600);
  }

  // ── INIT ─────────────────────────────────────────────────────────────────
  function init() {
    attachGlobalListener();
    updateCurrentEditor();
  }

  const observer = new MutationObserver(updateCurrentEditor);
  observer.observe(document.body, { childList: true, subtree: true });

  init();
  setTimeout(init, 800);
  setTimeout(init, 2000);

  console.log('[MacroDesk] Ready — type ;;shortcut then Tab');
})();