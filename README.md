# MacroDesk
### Your Support Team's Response Arsenal

MacroDesk is a Chrome extension that lets support agents save, manage, and instantly insert templated email responses directly into Zendesk — without leaving the ticket.

---

## Features

- **Rich text macros** — bold, italic, underline, bullet lists, numbered lists, and hyperlinks
- **;;shortcut trigger** — type `;;shortcut` + Tab anywhere in the Zendesk reply box to insert instantly
- **One-click insert** — click any macro from the popup to paste it directly into the active ticket
- **Dynamic categories** — create and delete your own categories to organise macros your way
- **Auto-link detection** — paste text containing URLs and they're automatically converted to clickable links
- **Search** — find any macro by name, shortcut, or body content
- **Usage tracking** — see how many times each macro has been used
- **Export / Import** — back up your macros as JSON or share them with teammates
- **{{Placeholders}}** — use `{{customer_name}}`, `{{amount}}`, `{{ticket_id}}` etc. for dynamic content

---

## Installation

1. Download or clone this repository
2. Open Chrome and go to `chrome://extensions`
3. Enable **Developer Mode** (toggle in the top right)
4. Click **Load unpacked**
5. Select the `ChromeExtension/` folder
6. Pin the **M/** icon to your toolbar for quick access

---

## Using MacroDesk in Zendesk

### Method 1 — Shortcut Trigger (fastest)
1. Open a Zendesk ticket and click into the reply box
2. Type `;;` followed by the macro shortcut — e.g. `;;refund-ok`
3. Press **Tab**
4. The macro body is inserted at your cursor
5. Delete the `;;refund-ok` text above it manually, then customise any `{{placeholders}}`

### Method 2 — Popup Insert
1. Click the **M/** extension icon in your Chrome toolbar
2. Search for a macro by name or shortcut
3. Filter by category using the tabs at the top
4. Click **↳ Insert** — the macro is pasted directly into the active Zendesk reply box
5. If you're not on Zendesk, clicking the button copies the macro to your clipboard instead

---

## Managing Macros

Open the full dashboard by clicking **⚙ Open MacroDesk** at the bottom of the popup, or by going to `chrome://extensions` → MacroDesk → **Details** → **Extension options**.

### Creating a Macro
1. Click **+ New Macro**
2. Fill in the macro name and a shortcut code (e.g. `refund-ok`, `pwd-reset`)
3. Select a category
4. Write your email body using the rich text toolbar — supports bold, italic, underline, links, and lists
5. Optionally add tags for easier searching
6. Click **Save Macro**

### Editing a Macro
Hover over any macro card and click the **✎** edit button. All fields are editable. Click **Save Macro** when done.

### Deleting a Macro
Hover over any macro card and click the **🗑** delete button. You will be asked to confirm.

### Rich Text Toolbar
| Button | Action |
|--------|--------|
| **B** | Bold |
| *I* | Italic |
| U | Underline |
| 🔗 Link | Insert hyperlink |
| • List | Unordered bullet list |
| 1. List | Numbered list |
| ✕ Clear fmt | Remove all formatting from selection |

---

## Managing Categories

Categories are fully dynamic — you are not limited to the four defaults.

**To add a category:** Type the name into the input at the bottom of the sidebar and click **+ Add** (or press Enter).

**To delete a category:** Hover over any custom category in the sidebar and click the **✕** button that appears. If the category contains macros, you will be asked to confirm — those macros will be moved to General automatically.

The four default categories (General, Billing, Technical, Onboarding) cannot be deleted.

---

## Export & Import

**Export:** Click **↓ Export** in the dashboard toolbar. Your macros are saved as a `macros-export.json` file.

**Import:** Click **↑ Import** and select a previously exported JSON file. Duplicate macros (matched by ID) are skipped automatically.

This is the recommended way to share a macro library across your support team — one person exports, everyone else imports.

---

## Placeholders

Use double curly braces in your macro body to mark dynamic fields:

```
Hi {{customer_name}},

Your refund of {{amount}} has been approved.

Reference: {{ticket_id}}

Best regards,
{{agent_name}}
```

After inserting a macro, manually replace each `{{placeholder}}` with the real value before sending.

---

## Auto-Link Detection

When writing or editing a macro body, any URL you paste is automatically detected and converted into a clickable hyperlink. This works for both `https://...` and bare `www.` addresses. If a URL is already wrapped in an `<a>` tag, it is left untouched.

---

## File Structure

```
ChromeExtension/
├── manifest.json       — Extension config (Manifest V3)
├── content.js          — Zendesk page integration, ;;shortcut listener
├── popup.html          — Toolbar popup UI
├── popup.js            — Popup logic
├── dashboard.html      — Full macro management dashboard
├── dashboard.js        — Dashboard logic (CRUD, categories, rich text)
├── sync-bridge.js      — Optional localStorage ↔ chrome.storage sync
└── README.md           — This file
```

---

## Permissions

| Permission | Why it's needed |
|------------|-----------------|
| `storage` | Save macros and categories in `chrome.storage.local` |
| `activeTab` | Detect whether the current tab is Zendesk |
| `clipboardWrite` | Copy macro text when not on Zendesk |

MacroDesk makes **zero network requests**. All data is stored locally on your device and never leaves your browser.

---

## Troubleshooting

**Buttons in the dashboard are unresponsive**
Reload the extension at `chrome://extensions`, then refresh the Zendesk tab. Always refresh the page after reloading the extension.

**;;shortcut + Tab not triggering**
Make sure the cursor is inside the Zendesk reply box (not the subject line or a sidebar field). Check the browser console for `[MacroDesk] Attached to CKEditor` to confirm the script loaded correctly.

**No macros or categories showing**
Open the browser console on the dashboard page and run:
```javascript
chrome.storage.local.remove(['macros_v2', 'categories_v1'], () => location.reload());
```
This resets storage and reloads the default sample data.

**Extension context invalidated error**
The extension was reloaded without refreshing the Zendesk tab. Press F5 on the Zendesk tab to reconnect.

---

## Version History

| Version | Changes |
|---------|---------|
| 1.3.0 | Rich text editor, dynamic categories, auto-link detection |
| 1.2.1 | Removed excess permissions, tightened security |
| 1.2.0 | Fixed CKEditor 5 injection via clipboard paste event |
| 1.1.0 | MV3 compliance — extracted all inline scripts |
| 1.0.0 | Initial release |

---

Made with ⚡ for support teams everywhere.