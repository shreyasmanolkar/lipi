import type { EditorState } from "@codemirror/state";
import { EditorView, ViewPlugin } from "./cm-view.ts";
import { markdownContextField } from "./context.ts";
import type { PluginSettings } from "../settings.ts";
import type { LocalEngine } from "../engine/types.ts";
import { createLocalEngine } from "../engine/local-engine.ts";
import { editorSettingsChanged, editorSettingsExtension } from "./editor-settings.ts";
import { typedInputExtension } from "./input-handler.ts";
import { allowedMode, cancelSession, createSessionField, defaultMode, setEditorMode, type EditorMode } from "./session-field.ts";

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
  readonly field: ReturnType<typeof createSessionField>;
  readonly extension;

  constructor(settings: PluginSettings, ownership: EditorOwnership, engine: LocalEngine = createLocalEngine()) {
    this.settings = settings;
    this.ownership = ownership;
    this.vaultMode = defaultMode(settings);
    const initialMode = () => this.settings.stateScope === "vault" ? this.vaultMode : defaultMode(this.settings);
    this.field = createSessionField(initialMode, initialMode, ownership.fileOf, engine);
    this.extension = [
      editorSettingsExtension(() => this.settings),
      this.field,
      markdownContextField,
      typedInputExtension(this.field, engine),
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
