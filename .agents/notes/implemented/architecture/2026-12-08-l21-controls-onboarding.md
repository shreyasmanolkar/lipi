# L21 · Commands, status controls and onboarding

**Status** · implemented; fresh-install and installed-host acceptance remains

## Problem

L08/L09 provide settings and editor-owned mode state, while L16/L19 provide literal controls, recovery and the candidate popup. L21 connects those capabilities to commands and visible controls without reaching a hidden or non-Markdown editor. See [FR-01–05/13](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#31-onboarding-language-toggle-and-ownership), [settings contract](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#36-settings-contract), and [AT-04/06/12/15](../../../../docs/Obsidian_Phonetic_Transliteration_PRD.md#64-acceptance-and-validation-suite).

## Decision

The [editor session owner](../../../../editor/phonetic-typing-view.ts) routes commands through the active Markdown source editor and its matching CM6 view. It excludes read-only views, leaves same-note splits independent under the default pane scope, and rejects a mobile-panel action if that panel no longer belongs to the active editor. The command set covers toggle, chooser, language cycle, EN, each currently enabled language, Keep-English, Revert, Literal-next, candidate list and settings. No default hotkey is registered.

Desktop shows a keyboard-operable status pill and a ribbon toggle. The status text names the active language and explains pauses such as protected code, metadata, links, selection, composition or uncertain Markdown. The status pill's context menu and the chooser command open the language menu. Mobile gets the ribbon and commands plus an editor-local CM6 panel with an explicit toggle and language select.

The settings tab provides an always-available, non-modal first-use section. The user chooses a preferred language, enables it in the active editor and can inspect local candidates in a separate practice field. Practice choices only update a preview; they do not dispatch into a note. The page documents optional Alt+L / Ctrl+Shift+Space suggestions and macOS equivalents, and directs users to Obsidian Hotkeys for assignment and conflict checks.

The manifest now allows mobile installation. Opening the specific settings tab from a command uses Obsidian's runtime `app.setting.open()` / `openTabById()` controller because the pinned 1.8.7 public typings expose tab registration but no typed command-to-tab navigation method. The command checks for these methods and falls back to an instruction to open the plugin settings manually.

## Consequences and risks

The command routes use active-view ownership instead of document-level keyboard handlers, so command and ribbon actions cannot rewrite an inactive split. The mobile panel follows the owning editor and is not constructed on desktop.

L21's full offline first-use acceptance cannot pass yet: `createLocalEngine()` currently constructs an empty registry, and reviewed Hindi/Marathi/Tamil/Bengali packs are not bundled. The settings practice field therefore reports when no local match exists. Pack readiness and packaging remain tracked by L13/L17/L18/L22. Physical mobile keyboard/IME checks and installed Obsidian split/popout checks remain tracked by L03/L24. The Playwright MCP browser was unavailable in this environment because its configured Chrome executable is missing.

## Verification

- `pnpm run typecheck` — passed.
- `pnpm run test:cm6` — passed, including active-view routing, pane independence, EN language retention, cycle order and enabled-language filtering.
- `pnpm run test:unit` — passed (6 test files).
- `pnpm run build` — passed; typecheck and bundle audit passed with host APIs externalized.
- `git diff --check` — passed.
- Playwright MCP — attempted; could not initialize because `/opt/google/chrome/chrome` is not installed.
- Installed desktop/mobile host, offline pack commit, popout and physical IME checks — pending as above.
