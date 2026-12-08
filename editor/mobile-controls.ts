import type { EditorState } from "@codemirror/state";
import { EditorView, showPanel, type Panel } from "./cm-view.ts";
import type { EditorIndicator } from "../ui/editor-indicator.ts";
import { LANGUAGE_LABELS, LANGUAGE_NAMES } from "../ui/editor-indicator.ts";
import type { NativeLanguage } from "../settings.ts";
import type { SessionState, createSessionField } from "./session-field.ts";

type SessionField = ReturnType<typeof createSessionField>;
type MobileView = Pick<EditorView, "state" | "dispatch">;

export interface MobileControlActions {
  enabledLanguages(): readonly NativeLanguage[];
  indicator(state: EditorState, session: SessionState): EditorIndicator;
  toggle(view: MobileView): boolean;
  setEnglish(view: MobileView): boolean;
  setLanguage(view: MobileView, language: NativeLanguage): boolean;
}

/** An editor-local control strip for mobile, routed back through active-pane ownership. */
export function mobileControlsExtension(field: SessionField, actions: MobileControlActions) {
  const create = (view: EditorView): Panel => {
    const document = view.dom.ownerDocument;
    const root = document.createElement("div");
    root.className = "lipi-mobile-controls";
    root.setAttribute("role", "group");
    root.setAttribute("aria-label", "Phonetic typing controls");

    const status = document.createElement("span");
    status.className = "lipi-mobile-status";
    status.setAttribute("aria-live", "polite");

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "lipi-mobile-toggle";

    const chooserLabel = document.createElement("label");
    chooserLabel.className = "lipi-mobile-chooser-label";
    chooserLabel.textContent = "Language";
    const chooser = document.createElement("select");
    chooser.className = "lipi-mobile-chooser";
    chooser.setAttribute("aria-label", "Choose transliteration language");

    const english = document.createElement("option");
    english.value = "en";
    english.textContent = "English (EN)";
    chooser.append(english);

    let languageKey = "";
    const updateOptions = () => {
      const languages = actions.enabledLanguages();
      const nextKey = languages.join(",");
      if (nextKey === languageKey) return;
      languageKey = nextKey;
      for (const option of Array.from(chooser.options)) {
        if (option.value !== "en") option.remove();
      }
      for (const language of languages) {
        const option = document.createElement("option");
        option.value = language;
        option.textContent = `${LANGUAGE_NAMES[language]} (${LANGUAGE_LABELS[language]})`;
        chooser.append(option);
      }
    };

    const render = () => {
      updateOptions();
      const session = view.state.field(field, false);
      if (!session) {
        status.textContent = "Phonetic typing unavailable";
        toggle.disabled = true;
        chooser.disabled = true;
        return;
      }
      const indicator = actions.indicator(view.state, session);
      if (status.textContent !== indicator.label) status.textContent = indicator.label;
      if (status.title !== indicator.title) status.title = indicator.title;
      const toggleText = indicator.enabled ? "Use English" : "Enable typing";
      if (toggle.textContent !== toggleText) toggle.textContent = toggleText;
      toggle.setAttribute("aria-label", indicator.enabled ? "Switch this editor to English" : "Enable transliteration in this editor");
      const selectedLanguage = indicator.enabled ? indicator.language : "en";
      if (chooser.value !== selectedLanguage) chooser.value = selectedLanguage;
      toggle.disabled = chooser.disabled = view.state.readOnly;
    };

    const toggleLanguage = () => {
      if (actions.toggle(view)) render();
    };
    const chooseLanguage = () => {
      const language = chooser.value;
      if (language === "en") actions.setEnglish(view);
      else if ((["hi", "mr", "ta", "bn"] as string[]).includes(language)) {
        actions.setLanguage(view, language as NativeLanguage);
      }
      render();
    };
    toggle.addEventListener("click", toggleLanguage);
    chooser.addEventListener("change", chooseLanguage);
    root.append(status, toggle, chooserLabel, chooser);
    render();

    return {
      dom: root,
      // Keep the editor-local controls next to the software keyboard on phones.
      // The panel remains part of this CM6 view, so split panes stay independent.
      top: false,
      update: render,
      destroy() {
        toggle.removeEventListener("click", toggleLanguage);
        chooser.removeEventListener("change", chooseLanguage);
      },
    };
  };

  return showPanel.of(create);
}
