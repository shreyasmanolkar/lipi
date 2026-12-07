import { type EditorView, type ViewUpdate, ViewPlugin } from "@codemirror/view";
import {
  registerSettingsView,
  settingsFromState,
} from "./editor-settings.ts";
import type { NativeLanguage } from "../settings.ts";

export class PhoneticTypingView {
  language: string;
  private settings: ReturnType<typeof settingsFromState>;
  private unregister: () => void;

  constructor(view: EditorView) {
    this.settings = settingsFromState(view.state);
    this.language = this.settings.newPaneMode === "native" ? this.settings.defaultLanguage : "en";
    this.unregister = registerSettingsView(view);
  }

  update(update: ViewUpdate): void {
    const nextSettings = settingsFromState(update.state);
    if (nextSettings === this.settings) return;
    this.settings = nextSettings;
    // A pane owns its current language. A settings change only falls back to
    // English when that language has been disabled; defaults apply to new panes.
    if (this.language !== "en" && !nextSettings.enabledLanguages.includes(this.language as NativeLanguage)) {
      this.language = "en";
    }
  }

  destroy(): void {
    this.unregister();
  }
}

export const phoneticTypingView = ViewPlugin.fromClass(PhoneticTypingView);
