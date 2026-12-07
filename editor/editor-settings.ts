import type { EditorState } from "@codemirror/state";
import { Compartment, Facet, StateEffect, StateField } from "./cm-state.ts";
import { createDefaultSettings, type PluginSettings } from "../settings.ts";

export const editorSettingsCompartment = new Compartment();

export const editorSettingsFacet = Facet.define<PluginSettings, PluginSettings>({
  combine: (settings) => settings[0] ?? createDefaultSettings(),
});

export const editorSettingsChanged = StateEffect.define<PluginSettings>();
const editorSettingsField = StateField.define<PluginSettings>({
  create: createDefaultSettings,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(editorSettingsChanged)) value = effect.value;
    }
    return value;
  },
  provide: (field) => editorSettingsFacet.from(field),
});

export function editorSettingsExtension(current: () => PluginSettings) {
  return editorSettingsCompartment.of(editorSettingsField.init(current));
}

export function settingsFromState(state: EditorState): PluginSettings {
  return state.facet(editorSettingsFacet);
}
