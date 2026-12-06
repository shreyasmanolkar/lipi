import { StateField } from "@codemirror/state";

// The simulation supplies the fixture identity normally provided by Obsidian.
export const editorInfoField = StateField.define({
  create: () => ({ file: { path: "Host-Probe.md" } }),
  update: (value) => value,
});
