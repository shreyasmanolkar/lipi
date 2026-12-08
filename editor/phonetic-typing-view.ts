import type { EditorState } from "@codemirror/state";
import { EditorView, ViewPlugin } from "./cm-view.ts";
import { classifyMarkdownContext, markdownContextField } from "./context.ts";
import type { NativeLanguage, PluginSettings } from "../settings.ts";
import { editorIndicator, type EditorIndicator } from "../ui/editor-indicator.ts";
import type { LocalEngine } from "../engine/types.ts";
import { createLocalEngine } from "../engine/local-engine.ts";
import { editorSettingsChanged, editorSettingsExtension } from "./editor-settings.ts";
import { typedInputExtension } from "./input-handler.ts";
import { canRevertLastConversion, revertLastConversion } from "./commit-builder.ts";
import { candidateTooltipExtension } from "./candidate-tooltip.ts";
import { mobileControlsExtension } from "./mobile-controls.ts";
import { vimModeGuardExtension, allowsTransliteration, vimModeForView } from "./vim-mode.ts";
import { buildSpeechInsertionTransaction, type SpeechInsertionTarget } from "../speech/insertion.ts";
import type { EditorView as CMEditorView } from "@codemirror/view";
import {
  allowedMode,
  cancelSession,
  createSessionField,
  defaultMode,
  keepLiteral,
  keepNextLiteral,
  openCandidatePopup,
  sessionStamp,
  setEditorMode,
  type EditorMode,
  type SessionState,
} from "./session-field.ts";

type SessionView = Pick<EditorView, "state" | "dispatch">;

interface EditorOwnership {
  editorOf(state: EditorState): object | null;
  fileOf(state: EditorState): object | null;
  activeEditor(): object | null;
}

/** One owner per Obsidian plugin instance, including its detached panes. */
export class EditorSessions {
  private readonly views = new Set<SessionView>();
  private settings: PluginSettings;
  private vaultMode: EditorMode;
  private disposed = false;
  private readonly ownership: EditorOwnership;
  private readonly hostApiVersion: string;
  private readonly engine: LocalEngine;
  private onChange?: () => void;
  private onSpeechTargetInvalidated?: (view: CMEditorView) => void;
  private speechCommitInProgress = false;
  private unsubscribeEngineStatus?: () => void;
  readonly field: ReturnType<typeof createSessionField>;
  readonly extension;

  constructor(settings: PluginSettings, ownership: EditorOwnership, hostApiVersion = "", engine: LocalEngine = createLocalEngine(), mobileControls = false) {
    this.settings = settings;
    this.ownership = ownership;
    this.hostApiVersion = hostApiVersion;
    this.engine = engine;
    this.engine.configureUserDictionary?.(settings.userDictionary);
    this.vaultMode = defaultMode(settings);
    const initialMode = () => this.settings.stateScope === "vault" ? this.vaultMode : defaultMode(this.settings);
    this.field = createSessionField(initialMode, initialMode, ownership.fileOf, engine);
    const resourceEngine = engine as LocalEngine & {
      setOwner?: (owner: object, language: NativeLanguage | null) => void;
      status?: (language: NativeLanguage) => { status: string };
      userDataReady?: (language: NativeLanguage) => boolean;
      onStatusChange?: (callback: () => void) => () => void;
    };
    this.unsubscribeEngineStatus = resourceEngine.onStatusChange?.(() => {
      for (const view of this.views) view.dispatch({});
      this.onChange?.();
    });
    this.extension = [
      editorSettingsExtension(() => this.settings),
      this.field,
      markdownContextField,
      vimModeGuardExtension(this.field, this.hostApiVersion),
      candidateTooltipExtension(this.field, this.hostApiVersion),
      typedInputExtension(this.field, engine, this.hostApiVersion),
      ...(mobileControls ? [mobileControlsExtension(this.field, {
        enabledLanguages: () => this.settings.enabledLanguages,
        indicator: (state, session) => editorIndicator(state, session, this.engineStatusProvider()?.(session.mode.language)),
        toggle: (view) => this.toggleActive(view),
        setEnglish: (view) => this.setEnglishActive(view),
        setLanguage: (view, language) => this.setLanguageActive(language, view),
      })] : []),
      EditorView.focusChangeEffect.of((_state, focusing) => focusing ? null : cancelSession.of(null)),
      ViewPlugin.define((view) => {
        const unregister = this.register(view);
        const resourceOwner = {};
        let ownedLanguage: NativeLanguage | null = null;
        const syncPackOwner = (): void => {
          const session = view.state.field(this.field, false);
          const nextLanguage = session?.mode.enabled ? session.mode.language : null;
          if (nextLanguage === ownedLanguage) return;
          ownedLanguage = nextLanguage;
          resourceEngine.setOwner?.(resourceOwner, nextLanguage);
        };
        syncPackOwner();
        return {
          update: () => {
            if (!this.speechCommitInProgress) this.onSpeechTargetInvalidated?.(view as CMEditorView);
            syncPackOwner();
            this.onChange?.();
          },
          destroy: () => {
            resourceEngine.setOwner?.(resourceOwner, null);
            unregister();
            if (!this.speechCommitInProgress) this.onSpeechTargetInvalidated?.(view as CMEditorView);
          },
        };
      }),
    ];
  }

  register(view: SessionView): () => void {
    if (!this.disposed) this.views.add(view);
    return () => { this.views.delete(view); };
  }

  private activeView(expected?: SessionView): SessionView | undefined {
    const active = this.ownership.activeEditor();
    if (!active) return undefined;
    const eligible = (view: SessionView) => this.ownership.editorOf(view.state) === active && !view.state.readOnly;
    if (expected) return this.views.has(expected) && eligible(expected) ? expected : undefined;
    return [...this.views].find(eligible);
  }

  private activeSessionView(expected?: SessionView): SessionView | undefined {
    this.syncFiles();
    return this.activeView(expected);
  }

  setOnChange(callback: (() => void) | undefined): void {
    this.onChange = callback;
  }

  setOnSpeechTargetInvalidated(callback: ((view: CMEditorView) => void) | undefined): void {
    this.onSpeechTargetInvalidated = callback;
  }

  captureSpeechTarget(): SpeechInsertionTarget | null {
    const view = this.activeSessionView() as CMEditorView | undefined;
    const state = view?.state;
    const session = state?.field(this.field, false);
    if (!view || !state || !session || state.readOnly || state.selection.ranges.length !== 1 || !state.selection.main.empty) return null;
    const position = state.selection.main.head;
    if (classifyMarkdownContext(state, { from: position, to: position }).kind !== "prose") return null;
    const editor = this.ownership.editorOf(state);
    if (!editor) return null;
    return {
      view,
      doc: state.doc,
      editor,
      file: session.file,
      from: position,
      to: position,
      language: session.mode.enabled ? session.mode.language : this.settings.defaultLanguage,
      modeEnabled: session.mode.enabled,
      modeLanguage: session.mode.language,
    };
  }

  isSpeechTargetCurrent(target: SpeechInsertionTarget): boolean {
    const view = target.view;
    if (!this.views.has(view) || this.ownership.activeEditor() !== target.editor || this.ownership.editorOf(view.state) !== target.editor) return false;
    const state = view.state;
    const session = state.field(this.field, false);
    return Boolean(session && !state.readOnly && session.file === target.file && state.doc === target.doc &&
      state.selection.ranges.length === 1 && state.selection.main.empty &&
      state.selection.main.anchor === target.from && state.selection.main.head === target.to &&
      session.mode.enabled === target.modeEnabled && session.mode.language === target.modeLanguage &&
      (session.mode.enabled ? session.mode.language : this.settings.defaultLanguage) === target.language &&
      classifyMarkdownContext(state, { from: target.from, to: target.to }).kind === "prose");
  }

  commitSpeechTarget(target: SpeechInsertionTarget, transcript: string): boolean {
    if (!this.isSpeechTargetCurrent(target)) return false;
    const transaction = buildSpeechInsertionTransaction(target, transcript);
    if (!transaction) return false;
    this.speechCommitInProgress = true;
    try {
      target.view.dispatch(transaction);
      return true;
    } finally {
      this.speechCommitInProgress = false;
    }
  }

  focusSpeechTarget(target: SpeechInsertionTarget): void {
    if (this.views.has(target.view) && this.ownership.activeEditor() === target.editor &&
        this.ownership.editorOf(target.view.state) === target.editor) target.view.focus();
  }

  canCaptureSpeechActive(): boolean {
    return this.captureSpeechTarget() !== null;
  }

  activeIndicator(expected?: SessionView): EditorIndicator | null {
    // This runs from a CM6 update callback, so it must never call syncFiles() and
    // dispatch a nested transaction while the view is still updating.
    const view = this.activeView(expected);
    const session = view?.state.field(this.field, false);
    const resourceEngine = this.engineStatusProvider();
    return view && session ? editorIndicator(view.state, session, resourceEngine?.(session.mode.language)) : null;
  }

  activeMode(expected?: SessionView): EditorMode | null {
    const session = this.activeSessionView(expected)?.state.field(this.field, false);
    return session ? { ...session.mode } : null;
  }

  activeOwnerDocument(): Document | null {
    const view = this.activeSessionView();
    return view ? (view as EditorView).dom.ownerDocument : null;
  }

  canToggleActive(expected?: SessionView): boolean {
    return this.activeSessionView(expected) !== undefined;
  }

  toggleActive(expected?: SessionView): boolean {
    const mode = this.activeMode(expected);
    return mode ? this.setActiveMode({ ...mode, enabled: !mode.enabled }, expected) : false;
  }

  setEnglishActive(expected?: SessionView): boolean {
    const mode = this.activeMode(expected);
    return mode ? this.setActiveMode({ ...mode, enabled: false }, expected) : false;
  }

  canSetLanguageActive(language: NativeLanguage, expected?: SessionView): boolean {
    return this.settings.enabledLanguages.includes(language) && this.activeSessionView(expected) !== undefined;
  }

  setLanguageActive(language: NativeLanguage, expected?: SessionView): boolean {
    if (!this.canSetLanguageActive(language, expected)) return false;
    return this.setActiveMode({ enabled: true, language }, expected);
  }

  canCycleLanguagesActive(expected?: SessionView): boolean {
    return this.settings.enabledLanguages.length > 0 && this.activeSessionView(expected) !== undefined;
  }

  cycleLanguagesActive(expected?: SessionView): boolean {
    const mode = this.activeMode(expected);
    if (!mode || this.settings.enabledLanguages.length === 0) return false;
    const languages = this.settings.enabledLanguages;
    const currentIndex = languages.indexOf(mode.language);
    const next = languages[(currentIndex + 1 + languages.length) % languages.length];
    return this.setActiveMode({ enabled: true, language: next }, expected);
  }

  canKeepEnglishActive(expected?: SessionView): boolean {
    const view = this.activeSessionView(expected);
    const session = view?.state.field(this.field, false);
    return session?.phase === "Collecting" || session?.phase === "ProvisionalPeriod";
  }

  keepEnglishActive(expected?: SessionView): boolean {
    const view = this.activeSessionView(expected);
    const session = view?.state.field(this.field, false);
    if (!view || !session) return false;
    const stamp = sessionStamp(session);
    if (!stamp) return false;
    view.dispatch({ effects: keepLiteral.of(stamp) });
    return true;
  }

  canOpenCandidatesActive(expected?: SessionView): boolean {
    const view = this.activeSessionView(expected);
    if (!view || !allowsTransliteration(vimModeForView(view as EditorView, this.hostApiVersion))) return false;
    const session = view.state.field(this.field, false);
    return session?.phase === "Collecting" || session?.phase === "ProvisionalPeriod";
  }

  openCandidatesActive(expected?: SessionView): boolean {
    const view = this.activeSessionView(expected);
    if (!view || !allowsTransliteration(vimModeForView(view as EditorView, this.hostApiVersion))) return false;
    const session = view?.state.field(this.field, false);
    const stamp = session ? sessionStamp(session) : null;
    if (!view || !stamp) return false;
    view.dispatch({ effects: openCandidatePopup.of(stamp) });
    return true;
  }

  canMarkLiteralNextActive(expected?: SessionView): boolean {
    const session = this.activeSessionView(expected)?.state.field(this.field, false);
    return Boolean(session?.mode.enabled && session.pauseReason === null && session.phase !== "EN" && session.phase !== "Paused");
  }

  markLiteralNextActive(expected?: SessionView): boolean {
    const view = this.activeSessionView(expected);
    const session = view?.state.field(this.field, false);
    if (!view || !session || !session.mode.enabled || session.pauseReason !== null ||
        session.phase === "EN" || session.phase === "Paused") return false;
    view.dispatch({ effects: keepNextLiteral.of(null) });
    return true;
  }

  canRevertLastConversionActive(expected?: SessionView): boolean {
    const view = this.activeSessionView(expected);
    return Boolean(view && canRevertLastConversion(view, this.field));
  }

  revertLastConversionActive(expected?: SessionView): boolean {
    const view = this.activeSessionView(expected);
    return Boolean(view && revertLastConversion(view, this.field));
  }

  syncFiles(): void {
    for (const view of this.views) {
      if (view.state.field(this.field).file !== this.ownership.fileOf(view.state)) view.dispatch({});
    }
  }

  setActiveMode(mode: EditorMode, expected?: SessionView): boolean {
    this.syncFiles();
    const active = this.activeView(expected);
    if (!active || !this.settings.enabledLanguages.includes(mode.language)) return false;
    if (this.settings.stateScope === "vault") {
      this.vaultMode = { ...mode };
      for (const view of this.views) view.dispatch({ effects: setEditorMode.of(this.vaultMode) });
    } else {
      active.dispatch({ effects: setEditorMode.of({ ...mode }) });
    }
    return true;
  }

  reconfigure(settings: PluginSettings): void {
    if (this.disposed) return;
    this.syncFiles();
    const scopeChanged = settings.stateScope !== this.settings.stateScope;
    const seed = this.activeView()?.state.field(this.field).mode ??
      (this.settings.stateScope === "vault" ? this.vaultMode : defaultMode(settings));
    if (scopeChanged) this.vaultMode = seed;
    this.vaultMode = allowedMode(this.vaultMode, settings);
    this.engine.configureUserDictionary?.(settings.userDictionary);
    this.settings = settings;
    for (const view of this.views) {
      const current = view.state.field(this.field).mode;
      const next = settings.stateScope === "vault" ? this.vaultMode
        : scopeChanged ? allowedMode(seed, settings) : allowedMode(current, settings);
      // Policy settings can change eligibility even when the mode stays the same.
      view.dispatch({ effects: [editorSettingsChanged.of(settings), setEditorMode.of(next)] });
    }
  }

  dispose(): void {
    this.disposed = true;
    this.onSpeechTargetInvalidated = undefined;
    for (const view of this.views) view.dispatch({ effects: cancelSession.of(null) });
    this.views.clear();
    this.unsubscribeEngineStatus?.();
    this.unsubscribeEngineStatus = undefined;
  }

  private engineStatusProvider(): ((language: NativeLanguage) => string) | undefined {
    const engine = this.engine as LocalEngine & {
      status?: (language: NativeLanguage) => { status: string };
      userDataReady?: (language: NativeLanguage) => boolean;
    };
    return engine.status ? (language) => {
      const status = engine.status!(language).status;
      return status !== "ready" && engine.userDataReady?.(language) ? "user-data" : status;
    } : undefined;
  }
}
