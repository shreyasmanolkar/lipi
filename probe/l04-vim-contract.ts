export type VimMode =
  | "off"
  | "insert"
  | "normal"
  | "visual"
  | "replace"
  | "command-line"
  | "unknown";

export interface VimSnapshot {
  hostApiVersion: string;
  hasAdapter: boolean;
  hasEventLifecycle: boolean;
  hasVimClassMarker: boolean;
  vimState?: unknown;
  dialogPresent?: boolean;
  overwrite?: unknown;
}

export interface EscapeKeySnapshot {
  key: string;
  defaultPrevented: boolean;
  isComposing: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

export const PINNED_HOST_API_VERSION = "1.13.7";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function classifyVimSnapshot(snapshot: VimSnapshot): VimMode {
  if (!snapshot.hasAdapter) {
    return snapshot.hasVimClassMarker ? "unknown" : "off";
  }

  if (
    snapshot.hostApiVersion !== PINNED_HOST_API_VERSION ||
    !snapshot.hasEventLifecycle ||
    !isRecord(snapshot.vimState)
  ) return "unknown";

  const vim = snapshot.vimState;
  const mode = vim.mode;
  const insertMode = vim.insertMode;
  const visualMode = vim.visualMode;
  const insertModeReturn = vim.insertModeReturn;
  const overwrite = snapshot.overwrite;

  if (
    typeof mode !== "string" ||
    typeof insertMode !== "boolean" ||
    typeof visualMode !== "boolean" ||
    typeof insertModeReturn !== "boolean" ||
    typeof overwrite !== "boolean"
  ) return "unknown";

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

export function shouldDismissInsertEscape(mode: VimMode, event: EscapeKeySnapshot): boolean {
  return mode === "insert" &&
    event.key === "Escape" &&
    !event.defaultPrevented &&
    !event.isComposing &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey;
}
