import { ViewPlugin, type EditorView } from "@codemirror/view";
import {
  allowsTransliteration,
  classifyVimSnapshot,
  shouldDismissInsertEscape,
  PINNED_HOST_API_VERSION,
  type VimMode,
} from "./l04-vim-contract";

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

interface VimEnabledView extends EditorView {
  cm?: LegacyCodeMirrorLike;
}

let forceUnknownVimModeForProbe = false;

function readLegacyAdapter(view: EditorView): LegacyCodeMirrorLike | undefined {
  return (view as VimEnabledView).cm;
}

export function vimModeForView(view: EditorView, hostApiVersion: string): VimMode {
  const adapter = readLegacyAdapter(view);
  const state = adapter?.state;
  const mode = classifyVimSnapshot({
    hostApiVersion,
    hasAdapter: adapter !== undefined,
    hasEventLifecycle:
      typeof adapter?.on === "function" && typeof adapter.off === "function",
    hasVimClassMarker: view.scrollDOM.classList.contains("cm-vimMode"),
    vimState: state?.vim,
    dialogPresent: state?.dialog !== undefined && state.dialog !== null && state.dialog !== false,
    overwrite: state?.overwrite,
  });
  return forceUnknownVimModeForProbe && mode !== "off" ? "unknown" : mode;
}

export function setL04ForceUnknownModeForProbe(force: boolean): void {
  forceUnknownVimModeForProbe = force;
}

type Trace = (event: string, detail?: Record<string, unknown>) => void;
type SessionAction = (view: EditorView) => void;

export function createL04VimExtension(
  trace: Trace,
  hostApiVersion: string,
  clearSession: SessionAction,
  dismissSession: (view: EditorView) => boolean,
) {
  return ViewPlugin.fromClass(class {
    private legacyAdapter: LegacyCodeMirrorLike | undefined;
    private destroyed = false;
    private lastMode: VimMode | undefined;

    private readonly modeChanged = (): void => {
      this.refresh("vim-mode-change");
    };

    private readonly keydownCapture = (event: KeyboardEvent): void => {
      const mode = vimModeForView(this.view, hostApiVersion);
      if (!shouldDismissInsertEscape(mode, {
        key: event.key,
        defaultPrevented: event.defaultPrevented,
        isComposing: event.isComposing || this.view.composing,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
      })) return;

      const dismissed = dismissSession(this.view);
      if (dismissed) {
        trace("l04.insert-escape-dismissed", {
          mode,
          prevented: false,
          propagationStopped: false,
          expectation: "same-Escape-exits-Insert",
        });
      }
    };

    constructor(private readonly view: EditorView) {
      view.dom.addEventListener("keydown", this.keydownCapture, true);
      this.synchronizeAdapter();
      this.refresh("view-created");
    }

    update(): void {
      this.synchronizeAdapter();
      this.refresh("view-update");
    }

    destroy(): void {
      this.destroyed = true;
      this.view.dom.removeEventListener("keydown", this.keydownCapture, true);
      this.detachAdapter();
      trace("l04.view-plugin-destroyed", { mode: this.lastMode ?? "unknown" });
    }

    private synchronizeAdapter(): void {
      const next = readLegacyAdapter(this.view);
      if (next === this.legacyAdapter) return;

      this.detachAdapter();
      if (hostApiVersion === PINNED_HOST_API_VERSION &&
          next && typeof next.on === "function" && typeof next.off === "function") {
        this.legacyAdapter = next;
        next.on("vim-mode-change", this.modeChanged);
        trace("l04.adapter-attached", { signal: "vim-mode-change" });
      }
    }

    private detachAdapter(): void {
      if (this.legacyAdapter && typeof this.legacyAdapter.off === "function") {
        this.legacyAdapter.off("vim-mode-change", this.modeChanged);
        trace("l04.adapter-detached", { signal: "vim-mode-change" });
      }
      this.legacyAdapter = undefined;
    }

    private refresh(reason: string): void {
      const mode = vimModeForView(this.view, hostApiVersion);
      if (mode !== this.lastMode) {
        trace("l04.mode", {
          mode,
          hostApiVersion,
          source: "guarded-view.cm.state.vim-plus-vim-mode-change",
          reason,
          transliterationAllowed: allowsTransliteration(mode),
        });
        const previous = this.lastMode;
        this.lastMode = mode;
        if (previous !== undefined) {
          // View updates cannot dispatch synchronously. The state field and input
          // handlers already reject conversion while the view is suspended.
          queueMicrotask(() => {
            if (!this.destroyed) clearSession(this.view);
          });
        }
      }

    }
  });
}

export { allowsTransliteration, classifyVimSnapshot } from "./l04-vim-contract";
