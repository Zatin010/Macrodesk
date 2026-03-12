/**
 * MacroDesk - Storage Sync Bridge
 * 
 * This script bridges the web app's localStorage with the 
 * Chrome extension's chrome.storage.local so both stay in sync.
 * 
 * Include this script in your web app's index.html if you want
 * the Chrome extension to automatically reflect any changes
 * made in the web dashboard.
 * 
 * Usage: Add <script src="sync-bridge.js"></script> to index.html
 * Only runs if Chrome extension API is available.
 */

(function() {
  'use strict';

  const STORAGE_KEY = 'macros_v2';

  // Check if Chrome extension API is available
  if (typeof chrome === 'undefined' || !chrome.storage) {
    console.log('[MacroDesk Sync] Chrome extension API not available. Running in standalone mode.');
    return;
  }

  console.log('[MacroDesk Sync] Extension detected. Enabling sync bridge.');

  /**
   * Sync localStorage → chrome.storage.local
   */
  function syncToExtension() {
    const data = localStorage.getItem(STORAGE_KEY);
    if (!data) return;

    try {
      const macros = JSON.parse(data);
      chrome.storage.local.set({ [STORAGE_KEY]: macros }, () => {
        console.log(`[MacroDesk Sync] Synced ${macros.length} macros to extension.`);
      });
    } catch (e) {
      console.error('[MacroDesk Sync] Failed to sync:', e);
    }
  }

  /**
   * Sync chrome.storage.local → localStorage (on page load)
   */
  function syncFromExtension() {
    chrome.storage.local.get([STORAGE_KEY], (result) => {
      const extMacros = result[STORAGE_KEY];
      if (!extMacros) return;

      const localData = localStorage.getItem(STORAGE_KEY);
      let localMacros = [];
      try { localMacros = JSON.parse(localData) || []; } catch {}

      // Merge: prefer extension data for use counts, prefer local for content
      const merged = mergeByLatest(localMacros, extMacros);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      console.log(`[MacroDesk Sync] Loaded ${merged.length} macros from extension.`);
    });
  }

  function mergeByLatest(local, ext) {
    const map = {};
    [...ext, ...local].forEach(m => {
      if (!map[m.id]) {
        map[m.id] = m;
      } else {
        // Keep higher use count
        map[m.id] = { ...map[m.id], uses: Math.max(map[m.id].uses || 0, m.uses || 0) };
      }
    });
    return Object.values(map);
  }

  // Run initial sync from extension on page load
  syncFromExtension();

  // Watch for localStorage changes (when macros are saved in the web app)
  const originalSetItem = localStorage.setItem.bind(localStorage);
  localStorage.setItem = function(key, value) {
    originalSetItem(key, value);
    if (key === STORAGE_KEY) {
      syncToExtension();
    }
  };

  // Listen for storage events from other tabs
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      syncToExtension();
    }
  });

})();
