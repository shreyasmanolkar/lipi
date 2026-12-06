import { StateField } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { PINNED_HOST_API_VERSION } from "./l04-vim-contract";

// The browser simulation represents a Vim-disabled Obsidian API 1.13.7 host.
export const apiVersion = PINNED_HOST_API_VERSION;

const simulatedEditorView = {
  cm: undefined,
  scrollDOM: { classList: { contains: () => false } },
} as unknown as EditorView;

export const editorEditorField = StateField.define<EditorView>({
  create: () => simulatedEditorView,
  update: (value) => value,
});

// The simulation supplies the fixture identity normally provided by Obsidian.
export const editorInfoField = StateField.define({
  create: () => ({ file: { path: "Host-Probe.md" } }),
  update: (value) => value,
});
