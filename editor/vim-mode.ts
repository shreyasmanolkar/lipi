import type { EditorView as CMEditorView } from "@codemirror/view";
import { ViewPlugin } from "./cm-view.ts";
import { cancelSession, type createSessionField } from "./session-field.ts";

export const PINNED_VIM_HOST_API_VERSION = "1.13.7";

export type VimMode = "off" | "insert" | "normal" | "visual" | "replace" | "command-line" | "unknown";

export interface VimSnapshot {
  readonly hostApiVersion: string;
  readonly hasAdapter: boolean;
  readonly hasEventLifecycle: boolean;
  readonly hasVimClassMarker: boolean;
  readonly vimState?: unknown;
  readonly dialogPresent?: boolean;
  readonly overwrite?: unknown;
}

interface VimStateLike {
  mode?: unknown;
  insertMode?: unknown;
  visualMode?: unknown;
  insertModeReturn?: unknown;
}

interface LegacyCodeMirrorLike {
  state?: {
    vim?: VimStateLike;
    dialog?: unknown;
    overwrite?: unknown;
  };
  on?: (event: string, callback: (payload?: unknown) => void) => void;
  off?: (event: string, callback: (payload?: unknown) => void) => void;
}

interface VimViewLike extends Pick<CMEditorView, "state" | "dispatch"> {
  scrollDOM?: Pick<CMEditorView["scrollDOM"], "classList">;
  cm?: LegacyCodeMirrorLike;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function classifyVimSnapshot(snapshot: VimSnapshot): VimMode {
  if (!snapshot.hasAdapter) return snapshot.hasVimClassMarker ? "unknown" : "off";
  if (snapshot.hostApiVersion !== PINNED_VIM_HOST_API_VERSION || !snapshot.hasEventLifecycle ||
      !isRecord(snapshot.vimState)) return "unknown";

  const vim = snapshot.vimState;
  const mode = vim.mode;
  const insertMode = vim.insertMode;
  const visualMode = vim.visualMode;
  const insertModeReturn = vim.insertModeReturn;
  const overwrite = snapshot.overwrite;
  if (typeof mode !== "string" || typeof insertMode !== "boolean" || typeof visualMode !== "boolean" ||
      typeof insertModeReturn !== "boolean" || typeof overwrite !== "boolean") return "unknown";

  if (snapshot.dialogPresent) return "command-line";
  if (overwrite || mode === "replace") return "replace";
  if (visualMode || mode === "visual") return "visual";
  if (insertModeReturn) return "normal";
  if (mode === "insert" && insertMode && !visualMode) return "insert";
  if (mode === "normal" && !insertMode && !visualMode) return "normal";
  return "unknown";
}

export function allowsTransliteration(mode: VimMode): boolean {
  return mode === "off" || mode === "insert";
}

export function vimModeForView(view: VimViewLike, hostApiVersion: string): VimMode {
  const adapter = view.cm;
  const state = adapter?.state;
  return classifyVimSnapshot({
    hostApiVersion,
    hasAdapter: adapter !== undefined,
    hasEventLifecycle: typeof adapter?.on === "function" && typeof adapter.off === "function",
    hasVimClassMarker: view.scrollDOM?.classList.contains("cm-vimMode") ?? false,
    vimState: state?.vim,
    dialogPresent: state?.dialog !== undefined && state.dialog !== null && state.dialog !== false,
    overwrite: state?.overwrite,
  });
}

/** Install and tear down the version-pinned Vim signal, clearing state on mode changes. */
export function vimModeGuardExtension(field: ReturnType<typeof createSessionField>, hostApiVersion: string) {
  return ViewPlugin.fromClass(class {
    private readonly view: CMEditorView;
    private legacyAdapter: LegacyCodeMirrorLike | undefined;
    private lastMode: VimMode | undefined;
    private destroyed = false;

    private readonly modeChanged = (): void => this.refresh();

    constructor(view: CMEditorView) {
      this.view = view;
      this.synchronizeAdapter();
      this.refresh();
    }

    update(): void {
      this.synchronizeAdapter();
      this.refresh();
    }

    destroy(): void {
      this.destroyed = true;
      this.detachAdapter();
    }

    private synchronizeAdapter(): void {
      const next = (this.view as VimViewLike).cm;
      if (next === this.legacyAdapter) return;
      this.detachAdapter();
      if (hostApiVersion === PINNED_VIM_HOST_API_VERSION && next &&
          typeof next.on === "function" && typeof next.off === "function") {
        this.legacyAdapter = next;
        next.on("vim-mode-change", this.modeChanged);
      }
    }

    private detachAdapter(): void {
      if (this.legacyAdapter && typeof this.legacyAdapter.off === "function") {
        this.legacyAdapter.off("vim-mode-change", this.modeChanged);
      }
      this.legacyAdapter = undefined;
    }

    private refresh(): void {
      const mode = vimModeForView(this.view as VimViewLike, hostApiVersion);
      if (mode === this.lastMode) return;
      this.lastMode = mode;
      this.clearSession();
    }

    private clearSession(): void {
      queueMicrotask(() => {
        if (!this.destroyed) this.view.dispatch({ effects: cancelSession.of(null) });
      });
    }
  });
}
