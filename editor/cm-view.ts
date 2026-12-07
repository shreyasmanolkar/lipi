// Keep the production bundle's host-owned view import at one entry point.
export {
  EditorView,
  ViewPlugin,
  keymap,
  repositionTooltips,
  showPanel,
  showTooltip,
  tooltips,
} from "@codemirror/view";
export type { Panel, Tooltip } from "@codemirror/view";
