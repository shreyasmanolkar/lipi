# PRD: Phonetic Typing for Obsidian

**Version:** 1.1 · **Date:** 6 December 2026 · **Status:** Proposed implementation baseline\
**Working name:** Phonetic Typing · **Proposed plugin ID:** `phonetic-typing` (availability must be checked before directory submission)  
**Audience:** Product, TypeScript engineering, language reviewers, QA, community maintainers.

Normative language: **MUST** is a release requirement; **SHOULD** requires a documented reason to deviate; **MAY** is optional. Performance, accuracy and adoption numbers below are targets, not measured results. Sources establish platform capabilities and external constraints; all UX contracts, budgets and roadmap estimates are product proposals.

## 1. Executive summary and problem statement

Build an offline-first input layer inside Obsidian’s Markdown editor: users type familiar Roman spellings, see native-script candidates, and commit the selected word on a boundary. Switching between English and an enabled language takes one action. Notes remain ordinary Unicode Markdown with no plugin-specific storage format.

The bundled offline engine MUST provide the complete typing experience on every supported platform and for every advertised language. Candidate generation, ranking and automatic commits MUST work with networking blocked from first run. Prioritize local language packs, ranking and performance before considering cloud integration. A future cloud provider MAY supply additional candidates after provider-specific opt-in and an explicit request for the current token. When the local engine cannot confidently convert a token, the automatic boundary action preserves the original Latin text.

The reference experience is Desh Keyboard’s English-letter input, native-language conversion and quick English/language switching. Its public site also offers voice input. This PRD borrows those interaction principles, not its branding, proprietary model, prediction data or undocumented implementation. It does not claim identical prediction quality. [S1]

The problem hypothesis is that some multilingual users lose writing flow when OS input switching interferes with application shortcuts, Vim workflows or Markdown syntax. OS IMEs vary by platform; this is a research hypothesis to validate, not a claim that all IMEs break Obsidian. The opportunity is editor-aware input that leaves code, links and metadata intact and can be enabled for one pane without changing the system keyboard.

### 1.1 Personas and jobs

| Persona | Concrete job | Required outcome |
|---|---|---|
| Bilingual note-taker | Write a Marathi journal with English product names | Switch quickly; preserve an English token without changing OS input |
| Writer | Draft Hindi prose with ambiguous Roman spellings | Inspect alternatives, commit predictably, recover raw input |
| Researcher | Mix Bengali notes, citations, formulas and code | Convert prose while preserving identifiers, URLs and equations |
| Student | Capture Tamil lecture notes on desktop and phone | Work offline; no account; touch-accessible candidates |
| Keyboard/Vim user | Alternate native prose with Markdown editing | Keep Normal-mode commands, undo and navigation dependable |

### 1.2 Value proposition and non-goals

The plugin provides per-editor language control, Markdown awareness, local prediction and reversible conversions. It does not replace the OS keyboard outside Obsidian, translate meaning, correct entire paragraphs, rewrite existing vault content, or provide full handwriting recognition. Search boxes, file rename dialogs, Properties UI, Canvas text cards and third-party editors are outside Phase 1. Reading view is display-only; Source mode and Live Preview are supported.

### 1.3 Success criteria and measurement

| KPI | Release or product target | Measurement |
|---|---|---|
| Input overhead | P95 ≤4 ms desktop / ≤8 ms mobile; P99 <16 ms | Instrumented release-build synthetic typing; plugin-owned synchronous work only |
| Local candidate readiness | P95 ≤30 ms desktop / ≤50 ms mobile after input | Timestamp input to candidate state; no intentional local debounce |
| Boundary commit | P95 <16 ms plugin processing | Input receipt to completed transaction dispatch; rendering measured separately |
| First use | ≥80% of 24 moderated participants commit a word and preserve an English token within 2 minutes | Six native readers/writers per MVP language |
| Offline candidate accuracy | Per language: top-1 ≥90%, top-5 ≥98% on common vocabulary; top-5 ≥90% on ambiguity/variant set | Held-out native-reviewed corpus with networking blocked; macro-average by word, report both sets separately |
| Adoption | ≥60% of consented beta participants activate by day 7; ≥40% of activated participants use it on ≥3 days in week 4 | Voluntary participant reports/local diagnostic exports |
| Satisfaction | ≥4.2/5 across ≥24 survey respondents | Explicit external survey; per-language breakdown |
| Integrity/privacy | Zero unresolved data-loss defects; zero plugin-originated network requests in Phase 1 and in the default configuration of later releases | Transaction fuzzing, end-to-end tests, network inspection |

Activation means selecting a non-English language and committing at least 20 tokens. A typing day means at least 20 commits. Do not infer retention from directory downloads. No client-side telemetry is included; counters exist only in a user-enabled, local diagnostics mode and are never transmitted automatically. Sharing diagnostics is manual and previewable. This respects the current community policy prohibition on client-side telemetry. [S3]

## 2. Scope and phased roadmap

### 2.1 Phase plan

| Phase | Included | Explicit exit gate |
|---|---|---|
| 1: MVP | Offline candidates; Hindi and Marathi as separate Devanagari language packs; Tamil; Bengali; toggle/chooser; status/ribbon/commands; boundary conversion; candidate popup; context bypass; recovery; basic mobile touch input | Every MVP language passes accuracy gate; desktop and mobile safety/compatibility matrix passes; fresh installation and first use work with networking blocked |
| 2: Language breadth and personalization | Gujarati, Telugu, Kannada, Malayalam, Punjabi Gurmukhi, Odia, Assamese, Nepali and Sanskrit packs; custom dictionary, literal-word overrides, validated phonetic rules; global phonetic pack pilots | Each advertised pack independently passes the offline quality gate with licensed data |
| 3: Speech and advanced mobile UX | Capability-gated Web Speech recognition; optional local or user-controlled Whisper service; mobile candidate strip, thumb-first controls and advanced accessibility | Permission, privacy, unsupported-device, interruption and audio cleanup tests pass |

Phase 1 MUST ship all four language profiles; the implementation order is Hindi/Marathi first, followed by Tamil/Bengali before MVP general availability. Calling an engine “Devanagari support” is insufficient because Marathi and Hindi require different vocabulary and ranking.

Cloud candidate lookup is deferred beyond the core roadmap. Evaluate it separately after the offline engine meets its accuracy, latency and compatibility gates. Phase 2 can ship independently.

Phase 2 “global phonetic scripts” is a framework commitment, not an all-language launch claim. Initial separate pilots: Russian phonetic Cyrillic and Japanese romaji-to-kana. Kana-to-kanji prediction, Chinese pinyin-to-Hanzi, Arabic/Persian/Urdu ranking and RTL UI need separate language-quality and interaction work. Script conversion alone does not qualify a pack for advertised predictive support. The [L31 pilot protocol](global-phonetic-pilots.md) records the proposed corpus, script, punctuation, and editor-interaction gates; it is not a support claim.

### 2.2 Planning estimate and sequencing

Estimate: 12 engineering weeks for Phase 1 with one full-time experienced TypeScript engineer and scheduled native-language reviewers; confidence medium-low until feasibility gates pass. This excludes review queue time and assumes licensed corpus availability.

1. **Weeks 1–2:** CM6 input/boundary, native composition, mobile input and Vim feasibility spikes; candidate prototype; corpus/license inventory. Block production build if safe boundary transformation or Vim behavior is unproven.
2. **Weeks 3–5:** State machine, local engine, Hindi/Marathi packs, transaction/history contracts and context classifier.
3. **Weeks 6–8:** Tamil/Bengali packs, settings, popup, touch controls, language review.
4. **Weeks 9–10:** Compatibility, accessibility, performance and fault injection; 24-person beta.
5. **Weeks 11–12:** Fix beta failures; package review; documentation; release candidate.

Phase 2 is estimated at 8–12 additional weeks, largely dependent on data and native review. Phase 3 requires a new estimate after microphone/runtime feasibility. Do not reduce privacy or integrity gates to meet these estimates.

### 2.3 Release categories

P0: no data loss, full offline typing, zero network requests in the default configuration, composition safety, syntax preservation, deterministic undo, advertised-platform function. P1: four language profiles, basic candidate UX and accuracy, accessible controls, bounded performance. P2: optional personalization and advanced interaction. All P0/P1 items are GA blockers. If a platform or language fails, narrow the explicitly documented release scope rather than claiming universal compatibility.

## 3. UX and functional requirements

### 3.1 Onboarding, language toggle and ownership

**FR-01:** Install disabled for transliteration (`EN`). First-run settings ask for preferred language and show a local practice field; no modal blocks writing. Selecting “Start typing” enables the chosen language in the active supported editor. No accounts or downloads are required.

**FR-02:** Desktop status bar pill shows `EN`, `मराठी`, `हिन्दी`, `தமிழ்` or `বাংলা` for the active editor. Primary click toggles EN ↔ last non-English language. Context-menu action opens the language chooser; touch controls provide an explicit chooser button. A paused indicator includes a tooltip such as “Hindi — paused in code.” Do not rely only on color.

**FR-03:** Add one ribbon icon that toggles the active scope and exposes an accessible menu for choosing a language. Register commands: Toggle transliteration; Choose language; Cycle enabled languages; Set English; Set each enabled language; Keep current word in English; Revert last conversion; Open settings. Commands operate only on an eligible active Markdown editor; otherwise toggle commands are unavailable and never modify a hidden editor.

**FR-04:** Hotkeys are application-wide Obsidian commands, not OS-global hooks. Ship no mandatory default binding. Suggest `Alt+L` or `Ctrl+Shift+Space` in onboarding, with macOS equivalents and a warning that OS/user bindings may reserve them. Let Obsidian’s Hotkeys UI own customization and conflict indication. Never register a document-level character listener or intercept Ctrl/Cmd shortcuts.

**FR-05: Default state scope is per editor pane.** Language and EN/native mode live in each CM6 editor instance. Another split of the same file has independent mode and candidate state. Opening a different file resets that instance to the configured new-pane default (EN by default), preventing accidental language carryover. Reopening the application starts panes at that default. Never store a language in note frontmatter.

Optional **global-to-this-vault session mode** synchronizes chosen language and EN/native mode to Markdown panes, including newly created panes. Composition buffer, popup, raw-token history and pause reason always remain per editor. Other vault windows are separate sessions. On scope change, cancel pending sessions as Latin; use the active pane’s mode to seed the new scope. Persist settings, not half-typed sessions.

Switching language, disabling the plugin, changing file, blurring the editor or moving the cursor outside the token closes the popup and retains raw Latin text without automatic conversion. Status/UI focus changes must not lose input. A deliberate candidate pointer selection is handled before blur cancellation.

### 3.2 Input model and state machine

**Decision:** Phase 1 uses a document-backed Latin buffer with live native candidate previews. Native text replaces the current word only on commit. This avoids repeatedly rewriting partial grapheme clusters and gives predictable undo. Inline replacement on every letter is a future experiment, not MVP behavior.

| State | Meaning | Exit |
|---|---|---|
| EN | Ordinary editor input | Explicit enable |
| Ready | Native mode, eligible prose, no active token | Typed Latin starts Collecting; context may pause |
| Collecting | Current contiguous Latin token tracked in document | Commit boundary/selection; Esc makes Literal; cancellation retains raw |
| Literal | This token explicitly preserved | Boundary ends exemption; deleting back into token preserves exemption |
| Paused | Protected context, multi-selection, native IME or unsupported Vim state | Guard clears; only newly typed eligible token starts conversion |

Pending requests are subordinate to Collecting; they are not permission to change text. A committed conversion stores a short-lived recovery record, not a long-lived composition state.

**FR-06:** Start a token only from actual typed ASCII letters at a collapsed single cursor in eligible prose. Track the range through document changes. Do not retroactively capture old Latin text when moving into a word. Editing an existing word stays literal unless the user explicitly invokes a future reconversion action. Case is retained in raw input; case-sensitive phonetic variants belong to the selected pack. Digits terminate a token unless consumed by explicit candidate number selection. Maximum token length is 64 Unicode code points; longer tokens remain literal with no repeated warnings.

**FR-07:** Every eligible letter updates local candidates immediately. Preview up to five native candidates and a separate “Keep ‘raw’” action. If lookup fails or confidence is below a per-language, validation-calibrated auto-commit threshold, show candidates but select the literal fallback for automatic boundaries. An explicit candidate choice can still commit. Do not silently output malformed syllables for an unknown spelling.

| Input while collecting | Required action |
|---|---|
| Space | Replace raw token with selected/high-confidence candidate and insert exactly one space in one transaction |
| Enter | Commit before newline; preserve Obsidian list continuation/indentation; never require a second Enter |
| Tab, visible popup | Commit selected candidate only; insert no tab |
| Tab, hidden popup | Commit if confident, then delegate normal indent/navigation semantics |
| Ordinary sentence punctuation `, ; : ! ?` | Commit, then preserve the exact punctuation; URL/path guards take priority |
| Period `.` | Keep raw token plus period provisionally until the next input resolves sentence versus domain; see URL rule below |
| Opening Markdown syntax `` ` [ { $ < # `` or backslash | Cancel token as raw; pass delimiter through; reclassify context |
| Closing Markdown syntax, `] } >`, `* _ ~`, `|`, `/`, `@`, `=` | Conservative raw cancellation at boundary; preserve syntax/identifier potential |
| Apostrophe or hyphen | Boundary by default; pack may consume only a declared phonetic escape sequence that cannot start Markdown syntax |
| Paste, drop, programmatic replacement | Preserve inserted content exactly; cancel overlapping session |
| Cursor move, selection expansion, editor blur | Leave raw text, close candidates; no delayed commit |

Punctuation tests MUST cover ASCII plus `।`, `॥`, Tamil/Bengali punctuation conventions and smart punctuation emitted by mobile keyboards. No automatic conversion of ASCII digits or punctuation to native equivalents in Phase 1. Decimal/address fragments remain literal under context guards.

**FR-08:** Enter must not swallow host list or table commands. The implementation rewrites only the active token in the same eligible boundary-input transaction when possible. A tested fallback may commit synchronously, then return control to the host Enter command with mapped cursor positions and a history-isolation boundary. Never synthesize DOM keyboard events or insert a plain newline as a substitute for Obsidian’s command. Host behavior takes priority if atomic integration cannot be established.

### 3.3 Candidate popup and key ownership

**FR-09:** Render a CM6 tooltip anchored to the token-end position. Use CM6 tooltip layout and cursor coordinates, not character-width estimates. Reposition on scroll, wrapping, zoom, layout resize and virtual-keyboard viewport change. Flip above the cursor when needed and constrain to the visible editor viewport. Do not steal editor focus. Candidates must never appear in another split/popout.

| Key/control | Default behavior when popup owns input |
|---|---|
| Down / Up | Enter explicit candidate navigation; move selection; clamp at ends |
| 1–5 | Select and commit the matching candidate only after explicit candidate navigation, or when the user enables direct-number mode |
| Tab | Select highlighted candidate; no delimiter |
| Enter | Select highlighted candidate and preserve host Enter/newline behavior |
| Esc | Keep raw Latin for this token and dismiss until next token |
| Pointer/tap | Select candidate and retain editor focus; no trailing space added |
| Keep-English row | Mark token Literal; keep its exact raw spelling |

Number-selection gating preserves mixed text such as `version2`. In the default mode, typing a digit without explicit candidate navigation keeps the raw Latin alphanumeric token and inserts the digit. Direct-number mode is opt-in and visibly labels 1–5. Unavailable candidate numbers pass through; they never disappear. A separate “Literal next token” command supports keyboard workflows without punctuation hacks.

**FR-10:** Up/Down/Tab are consumed only with a valid active candidate session and popup enabled. With popup disabled, automatic boundary conversion remains available, but these keys retain normal editor behavior. Modified shortcuts pass through. Existing host completion, snippet or editor-suggest ownership takes priority: suppress this popup when a known integration reports another owner. Do not scrape private DOM classes as the primary integration contract. Provide a manual-popup mode and a “disable candidate navigation keys” compatibility setting when ownership cannot be detected reliably.

**Vim exception:** In known Insert mode, candidate keys may operate; in Normal/Visual/Replace/command-line mode, pass all keys through and do not transliterate commands. In Vim, Esc both marks the token literal/dismisses suggestions and passes through so the first Esc exits Insert mode. “Keep current word” remains an explicit command for users wanting to stay in Insert mode. Do not require double Esc. Details of mode detection are a feasibility gate, not an assumed public API.

**Accessibility:** listbox/options semantics, selected option announcements through a polite live region, native language labels with English accessible names, visible focus/selection and high contrast. Candidate updates must not announce every letter at typing speed. Offer manual opening for screen-reader users. Touch targets ≥44 CSS px. No focus trap. Respect reduced motion and theme variables.

### 3.4 Backspace, undo and English preservation

**FR-11:** Before conversion, Backspace edits Latin normally and refreshes candidates. Do not override arbitrary native-script deletion; grapheme behavior belongs to the host. After conversion, normal Backspace removes a trailing delimiter first. If the cursor is then exactly at the unchanged end of the latest converted word, Backspace restores that word’s original Latin spelling in one undoable transaction. Mark the restored token Literal so its next boundary cannot immediately reconvert it. Subsequent Backspace deletes Latin normally.

Expose this smart-backspace behavior as a setting, default on, and always provide “Revert last conversion.” Recovery is valid only for the latest conversion in that editor with an exact text/range match. Cursor movement, blur, file switch, overlapping external edits, undo/redo or a later conversion invalidates it. An unrelated edit before the word maps the range only if the recovery selection conditions remain valid. Never guess the Latin spelling by reverse transliteration.

**FR-12:** A conversion plus its plugin-handled delimiter is one isolated history event: Undo restores raw Latin and removes that delimiter; Redo restores conversion and delimiter. Raw typing before it remains in earlier history. Candidate selection alone is one event. Host Enter may generate its own event in the documented fallback; in that case the first Undo removes the host newline/list edit and the second restores Latin. Verify these exact contracts against Obsidian’s installed history extension; do not install a second history extension or globally change history grouping. Recovery actions are also undoable.

**FR-13:** Preserve English through EN toggle, Esc/Keep-English, literal-next-token command and, in Phase 2, user overrides. Do not guess English solely from capitalization; “Ram” may be a native name. No automatic whole-word language detection in MVP. Conversions never alter surrounding English text.

Illustrative acceptance examples, promoted to fixed corpus fixtures only after native review:

| Language | Raw input | Expected candidate |
|---|---|---|
| Hindi | `namaste` | `नमस्ते` |
| Marathi | `namaskar` | `नमस्कार` |
| Bengali | `nomoskar` | `নমস্কার` |
| Tamil | `vanakkam` | `வணக்கம்` |

For each example, Space commits candidate plus one space; Esc followed by Space retains raw plus one space. `API` preserved using Keep-English must stay `API`. Hindi and Marathi candidate ordering must be independently tested, including Marathi `ळ`, vowel lengths and anusvara choices. Tamil tests include gemination and collapsed consonant distinctions; Bengali tests include alternate Roman vowel spellings and conjuncts.

### 3.5 Markdown and Obsidian context awareness

**FR-14:** Classify the current insertion range using the incremental syntax tree where available, plus bounded lexical guards for incomplete syntax. Inspect the token and boundary together before committing. Precedence: native composition/read-only/unsupported selection → protected syntax → literal exemption → transliteration. Failure or parser uncertainty is a pause, never permission to rewrite.

| Zone | Default | Boundary details/configuration |
|---|---|---|
| YAML frontmatter | Bypass entire frontmatter | Includes values; closing `---`/`...`; unterminated frontmatter is protected conservatively |
| Fenced/indented code | Bypass | Backtick and tilde fences of valid lengths; language labels, Dataview and DataviewJS included |
| Inline code | Bypass | Respect matching backtick-run lengths; unmatched opener protects remainder of line |
| Markdown links/images | Convert visible label only | Protect destination, title, reference ID and definition; respect escaped/nested brackets |
| URLs, autolinks, email, paths | Bypass token | Detect `http:`, `https:`, `mailto:`, `www.`, angle autolinks, `@`, `/`, drive/path patterns; preserve early URL prefixes before punctuation commits |
| Math | Bypass | `$…$`, `$$…$$`, declared `\(...\)` / `\[...\]`; escaped delimiters do not open math |
| Wikilinks/embeds | Bypass entire construct | `[[...]]`, `![[...]]`, heading/block IDs; optional “alias prose only” converts text after `|`, never target |
| Tags | Bypass | `#tag`, nested tags and active incomplete tag; configurable; heading marker plus space is prose afterward |
| HTML/comments/Obsidian comments | Bypass | Protect HTML attributes, `<!--…-->`, `%%…%%`; plain prose outside tags remains eligible |
| Templater/template syntax | Bypass | `<%…%>` and `{{…}}`; bounded scanner handles incomplete delimiters |
| Headings/lists/quotes/tasks/tables | Convert prose cells/text | Preserve structural markers, checkbox syntax and table pipes; commit prose before host list continuation |
| Block IDs/reference definitions | Bypass identifiers | Preserve `^block-id` and reference identifiers |

Controls group rules into metadata, code, math, links, identifiers and templates, with safe defaults. Advanced users may disable groups; show that syntax could then be altered. Root document syntax is never rewritten wholesale.

URL-prefix ambiguity is deliberate: do not auto-commit a token such as `https` on `:` or `www` on `.` when it matches a recognized URL prefix. For an otherwise eligible token followed by a period, retain `raw.` provisionally, with the candidate preview still available. The next alphanumeric character classifies the whole fragment as a literal domain/identifier; whitespace, Enter or another unambiguous sentence boundary instead commits the preceding word and preserves both period and following boundary in order. Explicit candidate selection can commit the word immediately while retaining the period. Blur or cursor movement leaves `raw.` unchanged. No idle timer guesses intent. Thus `namaste.` displays its candidate but automatically becomes native text only after a disambiguating boundary; this is a deliberate punctuation-latency exception. Slash, at-sign and path guards also favor literal preservation. Add explicit fixtures for `example.com`, `a@b.com`, `https://…`, Windows paths, version numbers and sentence-final punctuation; streaming ambiguity must not corrupt known addresses.

### 3.6 Settings contract

| Setting | Default | Behavior |
|---|---|---|
| Default language | Hindi; EN until user enables | Explicit onboarding can change it; no locale inference |
| Enabled languages | Four MVP profiles | English always available; require ≥1 native language |
| New-pane mode | EN | Optional start in configured default language |
| State scope | Per pane | Optional vault-session global scope |
| Candidate popup | On | Disabling does not disable boundary conversion |
| Candidate number keys | After navigation | Optional direct 1–5; raw alternative remains accessible |
| Candidate navigation keys | On | Disable for completion/plugin conflicts |
| Smart Backspace | On | Recovery command available regardless |
| Context bypass rules | All on | Individual groups configurable |
| Wikilink alias prose | Off | Allow conversion in visible aliases while keeping targets protected when link bypass is on |
| Engine | Offline | Bundled engine provides previews and automatic commits in all releases |
| Offline quality fallback | Keep Latin on low confidence | Never force uncertain conversion by default |
| Custom dictionary/rules | Empty; Phase 2 | Versioned exact overrides, aliases, literal words and validated mappings |
| Cloud suggestions (future) | Off | Provider-specific consent and endpoint configuration enable a per-token request action |
| Diagnostics | Off | Local counts/timings only; clear/export manually |

Settings are schema-versioned JSON via Obsidian `loadData`/`saveData`. Validate on load; preserve corrupt input as a recoverable backup and use safe defaults without overwriting it automatically. Schema v2 adds a separately versioned local dictionary. Exact overrides and aliases match case-insensitively by complete Latin token and produce one user-selected native form above bundled exact, fuzzy and rule candidates; aliases are alternate Latin spellings for a native form. Literal-word overrides suppress native candidates for that complete token and leave the Latin fallback available. Reject duplicate normalized word keys across all three word-entry groups.

User phonetic rules use `roman-map` (ASCII letters to a native-script fragment) or `orthographic-map` (a native-script fragment to another native-script fragment). Require unique IDs, valid script output, bounded text, and distinct priorities for alternatives that share a pattern. Reject conflicting same-pattern/same-priority rules. Limit local entries to 500 word entries and 128 rules per language; evaluation also shares the engine's bounded expansion budget and 32-state beam. User exact matches may auto-commit because the user explicitly selected their output; a language with custom rules requires explicit candidate choice because the bundled confidence calibration does not cover those rules. A word override never bypasses Markdown context protection or transaction/history checks.

No credentials, raw tokens or candidates in diagnostics. Plugin settings and dictionaries may be synchronized by vault tooling; explain that sensitive word overrides are ordinary plugin data and are not encrypted secret storage. Settings changes cancel active sessions and apply through reconfiguration effects without reopening files. A local user override or rule can run while its bundled pack is unavailable; bundled candidates remain unavailable until that pack is ready.

## 4. Technical architecture and system design

### 4.1 Integration and boundaries

Obsidian’s editor extensions are CM6 extensions and are registered with `registerEditorExtension`. This is the supported registration route. [S2] Commands use `MarkdownView`/Obsidian `Editor` for active-view eligibility and ordinary commands; editor-level input/state uses the CM6 instance supplied to extensions. Never depend on an undocumented `editor.cm` cast or modify notes through `Vault.modify` for input.

| Component | Responsibility | Must not do |
|---|---|---|
| `main.ts` | Lifecycle, commands, status/ribbon/settings, service wiring | Global keyboard interception |
| CM6 `StateField` | Token range/raw, mode, candidate revision, selection, literal exemption, recovery | Network, timers or DOM work |
| `StateEffect` / transaction annotation | Typed intents and plugin-origin guard | Encode sensitive data in logs |
| `ViewPlugin` | Composition lifecycle, async scheduling, cleanup, per-view integration | Dispatch recursively inside update |
| `EditorView.updateListener` | Observe doc/selection/focus changes; invalidate sessions; update UI | Rewrite every document change |
| Scoped `keymap` | Candidate selection and boundary commands only when eligible | Capture modifier shortcuts or Vim commands |
| CM6 tooltip provider | `StateField` → `showTooltip` / `Tooltip`; accessible candidate DOM | Edit content DOM directly |
| Context service | Syntax tree + lexical guards, parser-independent policy | Full-vault scans |
| Engine broker | Synchronous offline candidates and ranking, optional requested enrichment in a future release | Apply document edits |
| Transaction builder | Validated range replacement, selection mapping, annotations/history | Blind offset writes after async work |

CM6 provides state/view extensions, input handlers, keymaps and tooltip facilities; exact API types must be compiled against the host-compatible package versions. [S4] Externalize `obsidian` and host-supplied CM6 modules in the bundle to avoid duplicate state/module identities. Do not replace Obsidian’s history or language configuration.

### 4.2 Input and transaction pipeline

1. Observe actual editor text input through CM6 input facilities; use keymaps for semantic boundary commands. An eligible `inputHandler` may atomically replace raw+boundary for ordinary text input. Do not run a parallel blanket `keydown` transliterator.
2. Check composition, native mode, read-only state, collapsed single cursor, token ownership and context. All plugin-generated transactions carry a dedicated origin annotation to prevent feedback loops.
3. Keep a real Latin document range. On input updates, compute bounded local candidates and update session state; tooltip content is a projection, never the source of truth.
4. On commit, recheck expected raw substring and current selection, then replace only that range and preserve the triggering input/host command. Use CM6 change mapping for selections and retained ranges.
5. Use `Transaction.userEvent` to distinguish typing from paste, drop, history and programmatic edits. Metadata alone is insufficient authorization; enforce range/selection/composition checks too.
6. Non-keyboard text input may deliver an entire token, separator or replacement in one transaction. A narrow synchronous transaction filter may transform only verified user-input boundary transactions for this case. It must remain pure, use the same transaction builder, exclude composition/history/plugin-origin/paste, and avoid double transformation with the input handler. Prove this path on real iOS/Android before GA.
7. A future `ViewPlugin` integration schedules explicitly requested cloud suggestions outside the update cycle. Results enter via state effects on a safe later task only if the view/session remains valid. Never `dispatch` synchronously during an in-progress view update or from a state reducer.
8. Register extension cleanup and cancel timers/requests on unload/view destruction. A destroyed view must reject every pending result.

History uses explicit isolation annotations around conversions; compile and test `isolateHistory` against host-provided `@codemirror/commands`. Preserve host grouping rather than relying on a timing window. A non-history candidate-state effect does not change document history. Typed raw data and replacements are never excluded from history to conceal edits.

### 4.3 Strategy-based engine design

```ts
type LanguageId = 'hi' | 'mr' | 'ta' | 'bn'; // expanded by registry later
interface Candidate {
  id: string;
  text: string;
  source: 'override' | 'lexicon' | 'rules' | 'cloud';
  score: number; // comparable only within a versioned ranking policy
}
interface TokenRequest {
  language: LanguageId;
  raw: string;
  limit: number; // 1..5
}
interface LocalEngine {
  suggest(request: TokenRequest): readonly Candidate[];
  canAutoCommit(request: TokenRequest, candidate: Candidate): boolean;
}
interface PredictiveAdapter {
  suggest(request: TokenRequest, signal?: AbortSignal): Promise<readonly Candidate[]>;
}
interface SessionStamp {
  viewId: string;
  sessionId: number;
  revision: number;
  language: LanguageId;
  raw: string;
  from: number;
  to: number;
}
```

These are architectural contracts, not complete production implementation. Runtime response validation, error types, pack metadata and disposal are required in engineering. An adapter’s optional signal is capability-dependent; cancellation correctness must rely on session invalidation even when physical transport cancellation is unavailable.

#### Offline evaluation and decision

| Option | Useful capability | Product gap or constraint | Decision |
|---|---|---|---|
| Sanscript.js | Browser JS conversion across named Roman/script schemes | Upstream describes Sanskrit focus and partial other-language support; scheme conversion does not supply fuzzy word prediction [S5] | Optional pinned rule backend after license verification; not the prediction engine |
| Aksharamukha | Broad script conversion and orthographic handling | Upstream project includes Python backend and AGPL-3.0 licensing; not a drop-in lightweight permissive TS candidate engine [S6] | Exclude from MVP runtime; evaluate separately if distribution/license strategy changes |
| Custom TS trie + language packs | Deterministic Roman variants → ranked words; no runtime network | Requires licensed lexicons, native review and sustained maintenance | Required engine for every release |
| Cloud predictive service | Potentially richer ambiguity ranking | Privacy, latency, availability and supported API dependency | Deferred, explicitly requested candidates only |

The exact Sanscript package and all mapping data need pinned revision/license records; do not assume a dependency license automatically covers copied datasets. Proposed plugin license is MIT, contingent on a clean dependency/data audit. Do not copy Aksharamukha data/code into a permissive release without satisfying applicable licensing terms.

**Local engine algorithm:** Normalize lookup keys under pack-specific rules; preserve original raw case. An exact override (Phase 2) wins, then exact Roman aliases, then bounded fuzzy aliases, then deterministic grapheme-generation rules. A trie indexes common Roman variants; a capped beam combines phoneme choices and language-specific syllable rules. Rank with licensed frequency priors and explicit pack rules, never by scanning notes. Produce ≤5 deduplicated NFC candidate strings; keep literal fallback outside the native-candidate cap.

Keep Marathi/Hindi lexicons separate despite shared rendering script. Language packs contain vowel/consonant mappings, aspirates, vowel lengths, nasalization, conjunct/virama formation and language-specific orthographic exceptions. Tamil ambiguity needs lexical resolution; blindly importing a Sanskrit scheme is unacceptable. Rules assemble logical Unicode order, not visual glyph order. Preserve intentional joiners only from reviewed entries; never add ZWJ/ZWNJ opportunistically.

Bound computation: token ≤64 code points, fuzzy edit distance ≤2 for short tokens and ≤1 above 16 characters, beam width ≤32, candidate expansion ≤512 states per request. Stop at the budget and return validated candidates/literal fallback. Pack reviewers tune these limits only with benchmarks. Use grapheme-aware utilities with a bundled fallback if `Intl.Segmenter` is unavailable; CM6 offsets remain UTF-16 offsets. Normalize only inserted candidates, never the full note.

Data deliverable per MVP language: ≥5,000 reviewed common words with one or more licensed/reviewed Roman aliases, plus a held-out test corpus. A synthetic Romanization of a dictionary is only a starting dataset; it must not be mistaken for naturally typed aliases. Do not scrape proprietary keyboard suggestions. Language packs and executable assets ship with the release; no CDN/runtime code loading or self-updating dictionaries.

#### Deferred cloud suggestions

Google’s published Transliterate documentation is labeled deprecated. The existence of Input Tools endpoints must not be treated as a supported production API contract. [S7] A future adapter requires a documented service or user-controlled endpoint with verified terms, authentication, quotas, response schema and privacy disclosure. Google compatibility remains experimental until that gate is met.

Any future adapter MUST preserve these guarantees.

- Evaluate offline candidates first. Offer cloud lookup only for the current eligible token when there are unused candidate slots and candidate navigation has yet to begin. Typing, preview and boundary commits continue immediately while a requested lookup is pending.
- After provider-specific opt-in, a “Get online suggestions” action sends only the current Roman token and language for eligible tokens of at least two characters. Typing and low confidence never trigger a request. Consent UI must show a concrete example payload and disclose that even individual tokens may be sensitive.
- At most one active request per view, four per plugin session, and four new requests per second per session; coalesce identical concurrent keys. Reject input above 64 code points. Use a 1,200 ms logical deadline. No retry of typed tokens automatically.
- Cache memory-only LRU: ≤500 entries and ≤2 MiB, 15-minute TTL, keyed by provider/config version, language and exact token. Clear on disable, provider change and unload. No persistent network queue or disk token cache.
- Check complete `SessionStamp`, current substring, language and context on response. Discard if changed, committed, blurred, composing, paused or destroyed. Never replace committed text asynchronously.
- Cloud candidates may fill unused slots before explicit navigation. Preserve local candidate identity, order and confidence. Once the user navigates, freeze candidate identity and order until the token changes. Automatic boundaries use the confident local candidate or keep the original Latin. Committing a cloud candidate requires explicit selection.
- After three consecutive provider failures, open a 60-second circuit breaker. The next explicit lookup may probe once after cooldown. Disabling cloud suggestions invalidates outstanding work and clears cached provider results. Show availability on the request control.
- Use Obsidian’s cross-platform request utility where appropriate; do not assume its transport supports `AbortSignal`. If abort is unavailable, invalidate immediately and ignore eventual completion. Use generation checks regardless of transport.
- Reject executable data/HTML; render candidate strings with `textContent`; cap response at 64 KiB and candidate count before processing. HTTPS required except explicit advanced opt-in to loopback for a self-hosted service. Never embed provider secrets in the bundle.

Credentials must use a supported host secret facility if available in the tested baseline, otherwise session-memory entry by default. Never imply ordinary plugin JSON is secure storage. Persistent credentials require an explicit disclosure of storage/sync exposure. Phase 1 ships the bundled offline engine and packs without a provider adapter.

### 4.4 Cross-platform architecture

Use browser-compatible TS/JS and Obsidian APIs only. No `fs`, `path`, `child_process`, Electron imports, native binaries or Node-dependent runtime transitive dependencies. Obsidian documents that Node/Electron APIs are unavailable on mobile. [S8] Set `isDesktopOnly: false` only once supported mobile release gates pass.

Desktop status bar is supplementary. Mobile must provide ribbon/command access and a small in-editor toggle/chooser in Phase 1 because a desktop status bar may not be present. Touch candidate selection, correct virtual-keyboard anchoring and composition safety are MVP requirements; the Phase 3 work optimizes speed and ergonomics rather than postponing basic mobile correctness.

Observe text transactions, not just physical keydown: mobile keyboards may deliver replacements and composition. Do not disable system autocorrect globally or fight another IME. Explain that a Latin keyboard layout with keyboard autocorrect disabled gives the most predictable phonetic input; native-script keyboard input continues unmodified. Hardware keyboard shortcuts remain optional.

Use the editor’s owning document/window for DOM and viewport listeners so detached desktop windows work. Feature-detect modern browser features; avoid regex lookbehind and dependency assumptions unsupported by the chosen minimum runtime. Bundle all required assets. Build tooling may use Node; shipped runtime may not.

Support contract: Windows, macOS, Linux, iOS and Android on the explicitly tested Obsidian release matrix. “100% compatibility” is an acceptance objective within that matrix, not a promise covering every OS release, keyboard or third-party extension. Before beta, freeze a concrete `minAppVersion` from actual API and device tests and record it in `manifest.json`/`versions.json`; do not invent a minimum version from API assumptions. Test minimum and latest stable desktop/mobile releases at every GA candidate.

## 5. Edge cases, performance and risk mitigation

### 5.1 Native IME composition

On `compositionstart`, mark the view composing, retain raw text, cancel its transliteration session and dismiss candidates. While composition is active or CM6 reports composing, do not transform input, consume candidate keys or send cloud requests. Keyboard event flags alone are insufficient.

On `compositionend`, wait until the final native input transaction has settled. Leave all completed IME text, including Latin output, exactly as entered. Resume eligibility only for subsequent fresh non-composition typing. Handle platforms where the final input arrives after `compositionend` with a transaction-aware settling guard, not a guessed long timeout. Never treat native composition output as paste-to-transliterate. Test dead keys, accent composition, Gboard, iOS keyboards and native Indic IMEs.

### 5.2 Performance budgets and graceful degradation

| Stage | P95 desktop budget | P95 mobile budget | Control |
|---|---:|---:|---|
| Eligibility/context | 0.75 ms | 1.5 ms | Incremental tree, local guards |
| Session/range handling | 0.5 ms | 1 ms | O(token length) |
| Local lookup/ranking | 2 ms | 4 ms | Capped trie/beam; active pack only |
| Effects/transaction bookkeeping | 0.75 ms | 1.5 ms | Minimal state, no synchronous DOM measurement |
| Total synchronous work | 4 ms | 8 ms | P99 <16 ms |

DOM paint/layout is outside this synchronous budget but must be measured separately: target P95 input-to-visible-local-preview ≤50 ms desktop / ≤80 ms mobile on a 60 Hz display. Collect timing only in local developer/opt-in diagnostics. Never claim “zero latency”; local means zero network dependency.

Steady incremental memory target ≤25 MiB above editor baseline with one active pack; packaged `main.js` + all pack assets target ≤8 MiB uncompressed. Keep a synchronous small ruleset ready; initialize heavy pack indexes off the input path with bounded task chunks. During warm-up, preserve Latin and show “Preparing language” when no matching local user entry or rule is available; do not later rewrite warm-up text. Startup registration P95 ≤50 ms desktop / ≤100 ms mobile, excluding deferred pack initialization; active pack ready ≤500 ms desktop / ≤1 second mobile.

On repeated budget overruns, disable fuzzy expansion for that session, retaining exact lookup and rules. On an engine exception, keep raw text and disable that failing pack until an explicit retry. A faulty engine must not prevent ordinary editing. Test 1 MiB Markdown notes with large code blocks and 10,000 successive input events; never call `doc.toString()` on each keystroke. Context lexical scanning is capped at 2 KiB locally; use incremental cached block state for long/incomplete regions. If unresolved, pause conservatively.

### 5.3 Compatibility and integrity risks

| Risk/integration | Mitigation | Required evidence |
|---|---|---|
| Vim mode | Isolated, capability-tested mode adapter; Insert only; first Esc passes through | Built-in Vim mode transition, macro, dot-repeat, count, replace and undo tests |
| No stable Vim mode signal | Do not infer from typed `i`/`a` or CSS alone; fail closed in Vim; expose explicit compatibility status | Week-2 spike must establish safe tested adapter before advertising Vim support |
| Templater | Protect template spans; ignore programmatic expansion transactions | Expand while token active; no recursive conversion or shifted-offset overwrite |
| Dataview | Preserve fenced and inline query/code regions | Both query blocks and inline expressions unchanged |
| Linter/formatter | Invalidate/map session on external changes; revalidate exact substring | Save-format while popup/request active; no stale commit |
| Completion/snippets | Scoped key ownership, protected links, manual-popup fallback | Built-in wikilink/tag suggestions and common snippet expansion remain usable |
| Sync/external file update | Cancel on editor replacement/reload; never write via vault background transform | Update same note from another client while session active |
| Multicursor/nonempty selection | Bypass conversion and candidates | All cursor/selection changes preserved; status explains pause |
| Unicode/graphemes | Reviewed Unicode order; range mapping; no naive code-unit deletion | Combining marks, emoji adjacent to token, nukta, joiners and conjuncts |
| Ambiguous phonetics | Candidate choice and low-confidence literal fallback | Per-language variant/confusion corpus |
| Stale cloud results | Session stamps, substring guard, generation invalidation | Out-of-order response, language toggle, blur and deleted-view simulations |
| Plugin unload/crash | Cancel work; document-backed raw input | Disable during input/composition/request; reopen note without corruption |

Vim support is a core requirement, not a permission to depend silently on private fields. If only a version-pinned adapter is viable, document that dependency, guard access and pass a broad compatibility suite. Unknown/unsupported Vim mode must suspend transliteration instead of intercepting commands; this fallback alone does not satisfy the advertised full Vim-support launch gate.

### 5.4 Privacy, security and community submission

The default configuration MUST produce zero plugin-originated network requests, including analytics, fonts, CDNs and update checks. Pack initialization and updates use assets bundled with the plugin release. No note indexing is needed. Store only settings and intentional user dictionary entries. Keep raw buffers/recovery records ephemeral and clear on session end. Error logs contain error codes, pack versions and timing aggregates, never typed content or document paths.

Community release checklist: human-readable source, license and third-party notices; no obfuscation, runtime code downloads or self-updating dependencies; disclose network services, accounts, payments and privacy implications in README before cloud functionality is enabled. Current policies prohibit client-side telemetry and require licensing compliance and clear network disclosures. [S3] Recheck submission rules at release because directory policies can change.

Cloud consent is per provider and revocable. Disabling cloud suggestions invalidates pending work immediately and prevents new requests. New installs and upgrades without recorded provider consent start with cloud suggestions disabled. Third-party server retention is described according to verified provider terms, never promised as zero retention without evidence. The plugin cannot retract already transmitted tokens. Debug exports show a preview and contain no note content by default.

### 5.5 Phase 3 speech design constraints

Voice is a separate speech-to-text strategy, not phonetic transliteration of already recognized native words. Set recognition locale from language (`hi-IN`, `mr-IN`, `ta-IN`, `bn-IN`, subject to runtime/provider support). Recognition result replaces only a dedicated, validated insertion range. Interim hypotheses appear in an overlay; only final text becomes an undoable document transaction. Do not run native speech output through the Roman transliterator again.

Feature-detect Web Speech recognition and microphone access per runtime. Do not assume Web Speech is available or on-device on Electron/iOS/Android. Show supported/offline/network status before recording; request microphone access only after explicit record action. Stop recording on user stop, view/file change, backgrounding or permission loss. Microphone errors must leave editor text unchanged.

Whisper fallback choices: an explicitly configured local/user-controlled service, or a future bundled browser inference path only after model-license, storage, download-consent and device-performance evaluation. Do not silently install Python/native binaries or download model code. Cloud speech needs its own audio-upload consent, endpoint disclosure, timeout and retention statement. Show recording state and cancel control; discard temporary audio on cancel/completion, with no background retry. OS dictation remains compatible independent of this feature.

## 6. Engineering handoff and deliverables

### 6.1 Architecture data flow

The rendered diagram is normative. The compact ASCII equivalent below is included for plain-text engineering handoff.

```mermaid
flowchart TD
  A["Editor input or boundary command"] --> B["Eligibility and context gate"]
  B -->|Bypass| C["Host editor behavior"]
  B -->|Eligible| D["Per-editor Latin session"]
  D --> E["Bundled offline engine and ranker"]
  E --> G["Validated candidate state"]
  G -.->|Explicit request after local preview and consent| F["Future cloud adapter"]
  F -.->|Append current-session results to unused slots| G
  G --> H["CM6 cursor tooltip"]
  G -->|Boundary or explicit choice| I["Commit validation"]
  I --> J["CM6 transaction and history"]
  J --> D
```

```text
Keystroke / text input / boundary command
                  |
                  v
       Composition + context + mode gate --- bypass ---> Host editor
                  |
                  v
        Per-editor raw Latin session
                  |
                  v
       Offline trie / rules / ranker
                  |
                  v
        Candidate StateField ---> CM6 cursor Tooltip
                  |                Future cloud results may fill unused slots
                  |                after an explicit, consented request
                  |
          boundary / selection
                  v
       Validate raw range + session
                  |
                  v
       CM6 transaction + undo history
```

### 6.2 Proposed TypeScript repository

```text
phonetic-typing/
  main.ts                         # Obsidian plugin lifecycle and wiring
  cm6-extension.ts                # Extension composition and compartments
  settings.ts                     # Schema, defaults, validation, migrations
  types.ts                        # Language, candidate and engine contracts
  editor/
    session-field.ts              # Pure StateField + StateEffect definitions
    input-handler.ts              # Typed input and mobile boundary handling
    keymap.ts                     # Scoped candidate and commit commands
    transactions.ts               # Validated replacements and annotations
    history.ts                    # Isolation/recovery contracts
    context.ts                    # Markdown policy classifier
    composition.ts                # Native IME lifecycle guard
    vim-adapter.ts                # Isolated, capability-checked integration
  engines/
    local-engine.ts               # Strategy implementation
    broker.ts                     # Offline ranking and session validation
    trie.ts                       # Bounded alias lookup
    phonetic-rules.ts             # Language-aware syllable generation
    ranker.ts                     # Versioned deterministic ranking
    cloud-adapter.ts              # Deferred opt-in provider integration
    cache.ts                      # Bounded, memory-only LRU
  languages/
    registry.ts                   # Available packs and capability flags
    hi/                           # Hindi rules, aliases, frequencies, metadata
    mr/                           # Marathi profile, not a Hindi alias
    ta/                           # Tamil-specific rules and lexicon
    bn/                           # Bengali-specific rules and lexicon
  ui/
    candidate-tooltip.ts          # CM6 tooltip and accessible option view
    language-controls.ts          # Status pill, ribbon, mobile control
    language-picker.ts            # Language chooser
    settings-tab.ts               # Obsidian PluginSettingTab
    diagnostics.ts                # Local-only optional export
  dictionary/                     # Phase 2 validated overrides/import/export
  speech/                         # Phase 3 capability-based providers
  tests/
    unit/                         # State, ranking, context, migrations
    fixtures/                     # Reviewed inputs/outputs and protected Markdown
    integration/                  # Real CM6 transactions/history/composition
    e2e/                          # Desktop host flows; mobile test procedures
    performance/                  # Replay harness, memory and typing budgets
  scripts/                        # Build-time pack compiler/license audit
  docs/
    architecture.md
    compatibility-matrix.md
    language-quality-report.md
    privacy.md
    manual-mobile-test-plan.md
  manifest.json                   # Host-compatible minimum; mobile declaration
  versions.json
  styles.css                      # Scoped classes, Obsidian theme variables
  package.json
  package-lock.json
  tsconfig.json
  esbuild.config.mjs              # Host modules externalized
  README.md
  CHANGELOG.md
  LICENSE
  THIRD_PARTY_NOTICES.md
```

### 6.3 Handoff artifacts and ownership

| Deliverable | Accountable role | Acceptance evidence |
|---|---|---|
| Interaction prototype | Product + engineer | Typing, literal preservation, candidates, first-Esc Vim flow demonstrated |
| Feasibility ADRs | Staff architect | Boundary/Enter history behavior, mobile input sequencing, Vim adapter and module compatibility decisions |
| Four language packs | Language lead/reviewers | Dataset provenance/license, reviewed alias rules, held-out accuracy report |
| TS plugin release | Engineer | Reproducible locked build; `main.js`, `manifest.json`, `styles.css`, required bundled pack assets |
| Test report | QA/engineer | Platform/mode matrix, race cases, performance traces, zero-network capture |
| User documentation | Product/maintainer | Setup, hotkeys, syntax bypass, English tokens, recovery, mobile/Vim limits |
| Privacy/compliance documentation | Maintainer | README disclosures, notices, no automatic telemetry |
| Release/maintenance plan | Maintainer | Version mapping, rollback instructions, issue templates and language contribution guide |

One person may hold several roles; native-language acceptance must still be performed by proficient readers/writers, not inferred from automated Unicode checks.

### 6.4 Acceptance and validation suite

| ID | Scenario | Pass condition |
|---|---|---|
| AT-01 | Type each MVP fixture then Space | Expected native candidate + exactly one space; cursor at correct offset |
| AT-02 | Enter inside Markdown list/task/table context | Word converts; host continuation behavior preserved; documented undo sequence |
| AT-03 | Navigate candidates, select with 1–5/Tab/tap | Exact selected text; no lost literal digits; no unwanted delimiter |
| AT-04 | Esc then boundary; EN switch mid-token | Raw text retained; no stale auto-conversion |
| AT-05 | Backspace after conversion and delimiter deletion | Original raw spelling restored; no reconversion loop; Undo/Redo deterministic |
| AT-06 | Toggle/focus between two splits and popout | Independent sessions; correct active indicator; global scope tested separately |
| AT-07 | Protected Markdown corpus including incomplete syntax | Zero modifications in protected spans; prose outside still converts |
| AT-08 | Paste/drop, undo/redo, external edit, formatter | No accidental transliteration; stale ranges invalidated |
| AT-09 | IME start/end and final-input ordering | No double conversion, swallowed keys or corrupted composed text |
| AT-10 | Built-in Vim all modes and Insert Esc | Commands pass through; first Esc exits Insert; no popup interference |
| AT-11 | Future cloud lookup consent, explicit request, race, failure and disable | No request on typing or low confidence. A consented lookup sends only the requested token and language. Local candidates and automatic commit outcomes stay the same with fast, slow or failed responses. Cloud results require explicit selection. Stale responses have no effect. |
| AT-12 | Mobile software/hardware keyboard and touch | Same commit/literal safety; usable control without desktop status bar |
| AT-13 | Long document/token and replay stress | Budget met; memory bounded; exact text retained when degraded |
| AT-14 | Plugin disabled/unloaded during activity | Normal editor restored; pending work cannot dispatch; no raw-text loss |
| AT-15 | Fresh install and upgrade without cloud consent, with networking available and blocked | Zero plugin-originated requests during setup, pack initialization, typing and unload. With networking blocked, all advertised packs support previews, commits and recovery with bundled assets. |
| AT-16 | Theme, zoom, screen reader and keyboard-only | Popup stays anchored; selection announced; no focus trap |

Corpus plan per language: 1,000 held-out common tokens; 300 variant/ambiguous spellings; 100 mixed prose/code lines; 100 names/English literals/unknown words. Keep common accuracy, variant accuracy and unknown-word preservation separate. Two native reviewers adjudicate disputed expected candidates. Benchmark fuzzy input as actually typed, not only formal ITRANS strings. Report correction rate and Latin fallback rate alongside top-k accuracy so abstention cannot inflate quality claims.

Test unit invariants with property-based/random Unicode edits: only the owned token range changes; every range remains within the document; raw input is recoverable; protected text survives; invalidated asynchronous work has no document effects. Run composition and history integration against real CM6, not only DOM event mocks. Real-device manual coverage is mandatory because simulated keydown cannot establish mobile IME behavior.

Platform matrix records exact versions before beta: minimum/latest stable desktop host across Windows/macOS/Linux; iOS/iPadOS and Android on minimum-supported and current OS/device classes; at least one midrange Android and one supported older iPhone; Source/Live Preview; built-in Vim on/off; light/dark; split/popout; offline/slow network. Test current compatible Templater, Dataview and Linter separately and together and record their versions. A comprehensive matrix defines support; testing every possible plugin combination is not feasible.

### 6.5 Release and operational plan

Use a private developer build, then voluntary beta distribution, then the community submission path. Do not self-update the plugin; users use Obsidian’s mechanisms. Public changelog identifies supported languages, known limitations and data/model changes. Language-pack changes are versioned with fixtures so prediction regressions are reviewable.

No remote kill switch. Users can return to EN, disable an affected language or disable the plugin. A known critical data-integrity defect triggers a patched release and clear advisory. Settings migrations are reversible through backed-up data; never transform note contents as part of upgrades. Support issue templates request host/platform/plugin versions and a user-created minimal example rather than private vault exports.

### 6.6 Decisions fixed and gates remaining

The bundled offline engine is the release baseline for all four MVP language profiles on desktop and mobile. Boundary commits use document-backed Latin, and language state defaults to per pane. Cloud suggestions are deferred and require provider consent plus an explicit request for each token. Background text rewrites and automatic telemetry are prohibited.

Before production implementation proceeds beyond week 2, engineering must demonstrate the host Enter/history integration, safe Vim mode adapter, real mobile input/composition sequence, minimum host-version choice and licensed four-language corpus plan. These are named engineering gates with concrete evidence, not unspecified product placeholders. If a gate fails, document the result and revise scope before claiming support.

The approved desktop scaffold exception permits L07 to close with desktop build and lifecycle evidence while L06 remains open. The exception applies only to L07. Physical mobile input and composition evidence and native language corpus review remain release requirements.

The [L06 feasibility review](feasibility-gate.md) records the implementation decisions, outstanding sign-off evidence and production verification.

## 7. References and evidence notes

Checked 6 December 2026. Official docs/repositories are preferred; source-supported facts are limited to the claims identified above. Product requirements and numeric targets are original proposed decisions.

- **[S1] Desh Keyboard, official site:** https://www.deshkeyboard.com/ — Roman-letter native typing, English/language switching and voice feature reference. No inference about its model internals.
- **[S2] Obsidian official developer docs, editor extensions:** https://github.com/obsidianmd/obsidian-developer-docs/blob/main/en/Plugins/Editor/Editor%20extensions.md — CM6 integration and registration.
- **[S3] Obsidian developer policies:** https://docs.obsidian.md/community-directory/developer-policies — telemetry prohibition, network disclosures, licensing and prohibited self-updates.
- **[S4] CodeMirror reference manual:** https://codemirror.net/docs/ref/ — state/view/input/keymap/tooltip API reference. Full-page retrieval was unavailable during research; indexed reference excerpts established the API families. Verify exact signatures in host-compatible declarations during the feasibility spike. History reference: https://codemirror.net/docs/changelog/ .
- **[S5] Sanscript.js upstream:** https://github.com/indic-transliteration/sanscript.js/ — scheme conversion, Sanskrit focus, partial support for other languages. License for the exact selected package/revision and bundled maps must be audited before use.
- **[S6] Aksharamukha upstream README:** https://github.com/virtualvinodh/aksharamukha/blob/master/README.md — script/orthographic scope, Python backend and AGPL-3.0 declaration.
- **[S7] Google Transliterate documentation:** https://developers.google.com/transliterate — deprecated documentation; insufficient basis for a supported production endpoint. Official Input Tools behavior reference: https://www.google.com/intl/en-GB/inputtools/services/features/transliteration.html .
- **[S8] Obsidian mobile development:** https://docs.obsidian.md/Plugins/Getting%20started/Mobile%20development — mobile runtime limitations and manifest implications.
