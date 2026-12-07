import {
  Compartment,
  Facet,
  StateEffect,
  StateField,
  type EditorState,
} from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { createDefaultSettings, type PluginSettings } from "../settings.ts";

export const editorSettingsCompartment = new Compartment();
let currentSettings = createDefaultSettings();

export const editorSettingsFacet = Facet.define<PluginSettings, PluginSettings>({
  combine: (settings) => settings[0] ?? currentSettings,
});

export const editorSettingsChanged = StateEffect.define<PluginSettings>();
const editorSettingsField = StateField.define<PluginSettings>({
  create: () => currentSettings,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(editorSettingsChanged)) value = effect.value;
    }
    return value;
  },
  provide: (field) => editorSettingsFacet.from(field),
});

type ReconfigurableView = Pick<EditorView, "dispatch">;
const activeViews = new Set<ReconfigurableView>();

export function editorSettingsExtension(settings: PluginSettings) {
  currentSettings = settings;
  return editorSettingsCompartment.of(editorSettingsField);
}

export function settingsFromState(state: EditorState): PluginSettings {
  return state.facet(editorSettingsFacet);
}

export function registerSettingsView(view: ReconfigurableView): () => void {
  activeViews.add(view);
  let registered = true;
  return () => {
    if (!registered) return;
    registered = false;
    activeViews.delete(view);
  };
}

export function reconfigureEditorSettings(settings: PluginSettings): void {
  currentSettings = settings;
  const effects = [
    editorSettingsCompartment.reconfigure(editorSettingsField),
    editorSettingsChanged.of(settings),
  ];
  for (const view of [...activeViews]) view.dispatch({ effects });
}

export function activeEditorSettingsViewCount(): number {
  return activeViews.size;
}
