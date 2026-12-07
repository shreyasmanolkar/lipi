import type { EditorState } from "@codemirror/state";
import { EditorView, ViewPlugin } from "./cm-view.ts";
import { markdownContextField } from "./context.ts";
import type { PluginSettings } from "../settings.ts";
import type { LocalEngine } from "../engine/types.ts";
import { createLocalEngine } from "../engine/local-engine.ts";
import { editorSettingsChanged, editorSettingsExtension } from "./editor-settings.ts";
import { typedInputExtension } from "./input-handler.ts";
import { canRevertLastConversion, revertLastConversion } from "./commit-builder.ts";
import { candidateTooltipExtension } from "./candidate-tooltip.ts";
import { vimModeGuardExtension, allowsTransliteration, vimModeForView } from "./vim-mode.ts";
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
  readonly field: ReturnType<typeof createSessionField>;
  readonly extension;

  constructor(settings: PluginSettings, ownership: EditorOwnership, hostApiVersion = "", engine: LocalEngine = createLocalEngine()) {
    this.settings = settings;
    this.ownership = ownership;
    this.hostApiVersion = hostApiVersion;
    this.vaultMode = defaultMode(settings);
    const initialMode = () => this.settings.stateScope === "vault" ? this.vaultMode : defaultMode(this.settings);
    this.field = createSessionField(initialMode, initialMode, ownership.fileOf, engine);
    this.extension = [
      editorSettingsExtension(() => this.settings),
      this.field,
      markdownContextField,
      vimModeGuardExtension(this.field, this.hostApiVersion),
      candidateTooltipExtension(this.field, this.hostApiVersion),
      typedInputExtension(this.field, engine, this.hostApiVersion),
      EditorView.focusChangeEffect.of((_state, focusing) => focusing ? null : cancelSession.of(null)),
      ViewPlugin.define((view) => ({ destroy: this.register(view) })),
    ];
  }

  register(view: SessionView): () => void {
    if (!this.disposed) this.views.add(view);
    return () => { this.views.delete(view); };
  }

  private activeView(): SessionView | undefined {
    const active = this.ownership.activeEditor();
    if (!active) return undefined;
    return [...this.views].find((view) => this.ownership.editorOf(view.state) === active);
  }

  private activeSessionView(): SessionView | undefined {
    this.syncFiles();
    return this.activeView();
  }

  canKeepEnglishActive(): boolean {
    const view = this.activeSessionView();
    const session = view?.state.field(this.field, false);
    return session?.phase === "Collecting" || session?.phase === "ProvisionalPeriod";
  }

  keepEnglishActive(): boolean {
    const view = this.activeSessionView();
    const session = view?.state.field(this.field, false);
    if (!view || !session) return false;
    const stamp = sessionStamp(session);
    if (!stamp) return false;
    view.dispatch({ effects: keepLiteral.of(stamp) });
    return true;
  }

  canOpenCandidatesActive(): boolean {
    const view = this.activeSessionView();
    if (!view || !allowsTransliteration(vimModeForView(view as EditorView, this.hostApiVersion))) return false;
    const session = view.state.field(this.field, false);
    return session?.phase === "Collecting" || session?.phase === "ProvisionalPeriod";
  }

  openCandidatesActive(): boolean {
    const view = this.activeSessionView();
    if (!view || !allowsTransliteration(vimModeForView(view as EditorView, this.hostApiVersion))) return false;
    const session = view?.state.field(this.field, false);
    const stamp = session ? sessionStamp(session) : null;
    if (!view || !stamp) return false;
    view.dispatch({ effects: openCandidatePopup.of(stamp) });
    return true;
  }

  canMarkLiteralNextActive(): boolean {
    const session = this.activeSessionView()?.state.field(this.field, false);
    return Boolean(session?.mode.enabled && session.pauseReason === null && session.phase !== "EN" && session.phase !== "Paused");
  }

  markLiteralNextActive(): boolean {
    const view = this.activeSessionView();
    const session = view?.state.field(this.field, false);
    if (!view || !session || !session.mode.enabled || session.pauseReason !== null ||
        session.phase === "EN" || session.phase === "Paused") return false;
    view.dispatch({ effects: keepNextLiteral.of(null) });
    return true;
  }

  canRevertLastConversionActive(): boolean {
    const view = this.activeSessionView();
    return Boolean(view && canRevertLastConversion(view, this.field));
  }

  revertLastConversionActive(): boolean {
    const view = this.activeSessionView();
    return Boolean(view && revertLastConversion(view, this.field));
  }

  syncFiles(): void {
    for (const view of this.views) {
      if (view.state.field(this.field).file !== this.ownership.fileOf(view.state)) view.dispatch({});
    }
  }

  setActiveMode(mode: EditorMode): boolean {
    this.syncFiles();
    const active = this.activeView();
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
    for (const view of this.views) view.dispatch({ effects: cancelSession.of(null) });
    this.views.clear();
  }
}
