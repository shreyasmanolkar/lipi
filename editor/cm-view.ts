// Keep the production bundle's host-owned view import at one entry point.
export {
  EditorView,
  ViewPlugin,
  keymap,
  repositionTooltips,
  showTooltip,
  tooltips,
} from "@codemirror/view";
export type { Tooltip } from "@codemirror/view";
