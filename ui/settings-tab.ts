import { Notice, PluginSettingTab, Setting } from "../host-api.ts";
import type { App } from "../host-api.ts";
import type { Candidate } from "../engine/types.ts";
import type { BypassGroup, NativeLanguage, PluginSettings } from "../settings.ts";
import { BYPASS_GROUPS, LANGUAGES } from "../settings.ts";
import { normalizeUserDictionary } from "../engine/user-dictionary.ts";
import { LANGUAGE_LABELS } from "./editor-indicator.ts";
import type PhoneticTypingPlugin from "../main.ts";
import { BUNDLED_PACK_NOTICES } from "../engine/bundled-packs.ts";

const LANGUAGE_NAMES: Record<NativeLanguage, string> = {
  hi: "Hindi",
  mr: "Marathi",
  ta: "Tamil",
  bn: "Bengali",
};

const BYPASS_NAMES: Record<BypassGroup, string> = {
  metadata: "Metadata",
  code: "Code",
  math: "Math",
  links: "Links and destinations",
  identifiers: "Tags and identifiers",
  templates: "Templates and comments",
};

export class PhoneticTypingSettingsTab extends PluginSettingTab {
  private readonly packStatusEls = new Map<NativeLanguage, HTMLElement>();
  private readonly practiceOwner = {};
  private refreshPractice?: () => void;

  constructor(app: App, private readonly plugin: PhoneticTypingPlugin) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.createEl("h2", { text: "Phonetic Typing" });

    const settings = this.plugin.settings;
    const update = (change: (current: PluginSettings) => PluginSettings): void => {
      void this.plugin.updateSettings(change(this.plugin.settings)).catch(() => {
        new Notice("Settings are active for this session but could not be saved.");
      });
    };

    containerEl.createEl("h3", { text: "First use" });
    containerEl.createEl("p", {
      text: "Phonetic Typing starts in English (EN). Choose a language below, then enable it in the active Markdown editor. Setup stays here while you keep using Obsidian; no dialog blocks writing.",
      cls: "lipi-onboarding-copy",
    });

    new Setting(containerEl)
      .setName("Language to start with")
      .setDesc("This language is selected when you enable transliteration in a new editor pane.")
      .addDropdown((dropdown) => {
        for (const language of LANGUAGES) {
          if (language === "en") continue;
          dropdown.addOption(language, `${LANGUAGE_NAMES[language]} (${LANGUAGE_LABELS[language]})`);
        }
        dropdown.setValue(settings.defaultLanguage);
        dropdown.onChange((value) => {
          if (value === "en" || !LANGUAGES.includes(value as typeof LANGUAGES[number])) return;
          update((current) => {
            const language = value as NativeLanguage;
            const enabledLanguages = current.enabledLanguages.includes(language)
              ? current.enabledLanguages
              : [...current.enabledLanguages, language];
            return { ...current, defaultLanguage: language, enabledLanguages };
          });
        });
      })
      .addButton((button) => {
        button.setButtonText("Enable in active editor");
        button.setCta();
        button.onClick(() => {
          if (this.plugin.enableLanguageInActiveEditor(this.plugin.settings.defaultLanguage)) {
            new Notice(`${LANGUAGE_NAMES[this.plugin.settings.defaultLanguage]} enabled in the active editor. Space commits a confident local candidate when one is available; Esc keeps the exact English text.`);
          } else {
            new Notice("Open an editable Markdown note in Source or Live Preview, then enable a language again.");
          }
        });
      });

    this.renderPracticeField(containerEl, settings.defaultLanguage);

    containerEl.createEl("p", {
      text: "Hotkeys are assigned in Obsidian Settings → Hotkeys. Suggested bindings: Alt+L or Ctrl+Shift+Space; on macOS, Option+L or Cmd+Shift+Space. Check for operating-system and existing command conflicts before assigning one. No hotkey is preassigned.",
      cls: "lipi-hotkey-guidance",
    });

    new Setting(containerEl)
      .setName("New pane mode")
      .setDesc("New editor panes start in English by default.")
      .addDropdown((dropdown) => {
        dropdown.addOption("en", "English (EN)");
        dropdown.addOption("native", "Configured native language");
        dropdown.setValue(settings.newPaneMode);
        dropdown.onChange((value) => {
          if (value !== "en" && value !== "native") return;
          update((current) => ({ ...current, newPaneMode: value }));
        });
      });

    new Setting(containerEl)
      .setName("State scope")
      .setDesc("Per pane keeps language and mode independent in split editors.")
      .addDropdown((dropdown) => {
        dropdown.addOption("pane", "Per pane");
        dropdown.addOption("vault", "Vault session");
        dropdown.setValue(settings.stateScope);
        dropdown.onChange((value) => {
          if (value !== "pane" && value !== "vault") return;
          update((current) => ({ ...current, stateScope: value }));
        });
      });

    new Setting(containerEl).setName("Enabled languages").setHeading();
    for (const language of LANGUAGES) {
      if (language === "en") continue;
      const enabled = settings.enabledLanguages.includes(language);
      new Setting(containerEl)
        .setName(LANGUAGE_NAMES[language])
        .addToggle((toggle) => {
          toggle.setValue(enabled);
          toggle.onChange((value) => {
            const current = this.plugin.settings;
            const enabledLanguages = value
              ? current.enabledLanguages.includes(language)
                ? current.enabledLanguages
                : [...current.enabledLanguages, language]
              : current.enabledLanguages.filter((item) => item !== language);
            if (enabledLanguages.length === 0) {
              new Notice("Enable at least one native language.");
              toggle.setValue(true);
              return;
            }
            const defaultLanguage = enabledLanguages.includes(current.defaultLanguage)
              ? current.defaultLanguage
              : enabledLanguages[0];
            update((latest) => ({ ...latest, enabledLanguages, defaultLanguage }));
          });
        });
    }

    containerEl.createEl("h3", { text: "Language packs" });
    containerEl.createEl("p", {
      text: "Compiled packs are bundled with the plugin and work offline. While a pack is preparing, bundled candidates stay unavailable; matching local overrides and rules remain available. A failed pack stays disabled until you retry it here.",
      cls: "lipi-pack-description",
    });
    this.packStatusEls.clear();
    for (const language of LANGUAGES) {
      if (language === "en") continue;
      const row = new Setting(containerEl).setName(LANGUAGE_LABELS[language] + ` (${LANGUAGE_NAMES[language]})`);
      const status = row.controlEl.createEl("span", { cls: "lipi-pack-status" });
      this.packStatusEls.set(language, status);
      row.addButton((button) => {
        button.setButtonText("Retry");
        button.setTooltip(`Retry the ${LANGUAGE_NAMES[language]} pack initialization`);
        button.setDisabled(this.plugin.resources?.status(language).status !== "failed");
        button.onClick(() => {
          if (this.plugin.resources?.retry(language)) this.refreshPackStatuses();
        });
      });
    }
    this.refreshPackStatuses();
    const noticeEntries = Object.entries(BUNDLED_PACK_NOTICES);
    if (noticeEntries.length > 0) {
      const details = containerEl.createEl("details", { cls: "lipi-pack-notices" });
      details.createEl("summary", { text: "Pack licenses and attribution" });
      const notices = details.createEl("pre");
      notices.textContent = noticeEntries.map(([language, notice]) => `(${language})\n${notice}`).join("\n\n");
    }

    new Setting(containerEl).setName("Context bypass").setHeading();
    for (const group of BYPASS_GROUPS) {
      new Setting(containerEl)
        .setName(BYPASS_NAMES[group])
        .setDesc("Keep text in this syntax group unchanged. Disabling this may allow syntax to be altered.")
        .addToggle((toggle) => {
          toggle.setValue(settings.bypassGroups[group]);
          toggle.onChange((value) => {
            update((current) => ({
              ...current,
              bypassGroups: { ...current.bypassGroups, [group]: value },
            }));
          });
        });
    }

    new Setting(containerEl)
      .setName("Convert wikilink aliases")
      .setDesc("Allow transliteration in display aliases while keeping wikilink and embed targets unchanged.")
      .addToggle((toggle) => {
        toggle.setValue(settings.wikiAliasProse);
        toggle.onChange((value) => update((current) => ({ ...current, wikiAliasProse: value })));
      });

    containerEl.createEl("h3", { text: "Local word overrides and phonetic rules" });
    containerEl.createEl("p", {
      text: "These entries run locally. Exact overrides and aliases take priority over bundled candidates; literal words keep their Latin spelling. Rules accept roman-map or orthographic-map entries and are evaluated within fixed per-word limits. This data is stored in plugin settings and may be copied by vault sync; it is ordinary plugin data, not encrypted secret storage.",
      cls: "lipi-user-dictionary-description",
    });
    const dictionaryEditor = containerEl.createEl("textarea", { cls: "lipi-user-dictionary-editor" });
    dictionaryEditor.setAttribute("aria-label", "Local word overrides, aliases, literal words, and phonetic rules JSON");
    dictionaryEditor.spellcheck = false;
    dictionaryEditor.value = JSON.stringify(settings.userDictionary, null, 2);
    const dictionaryActions = new Setting(containerEl).setName("Local dictionary data");
    dictionaryActions.addButton((button) => {
      button.setButtonText("Validate and save");
      button.setCta();
      button.onClick(() => {
        let dictionary;
        try {
          dictionary = normalizeUserDictionary(JSON.parse(dictionaryEditor.value));
        } catch (error) {
          const message = error instanceof Error ? error.message : "The dictionary data is invalid.";
          new Notice(message);
          return;
        }
        void this.plugin.updateSettings({ ...this.plugin.settings, userDictionary: dictionary })
          .then(() => new Notice("Local dictionary saved. Active word sessions were cancelled."))
          .catch(() => new Notice("Local dictionary is active for this session but could not be saved."));
      });
    });
    const dictionaryExample = containerEl.createEl("details", { cls: "lipi-user-dictionary-example" });
    dictionaryExample.createEl("summary", { text: "Show JSON example" });
    const example = dictionaryExample.createEl("pre");
    example.textContent = JSON.stringify({
      schemaVersion: 1,
      exactOverrides: [{ id: "hello-hi", language: "hi", raw: "namaste", native: "नमस्ते" }],
      aliases: [{ id: "greeting-alias", language: "hi", alias: "namaskar", native: "नमस्ते" }],
      literalWords: [{ id: "keep-api", language: "hi", raw: "api" }],
      rules: [{ id: "q-to-ka", language: "hi", kind: "roman-map", from: "q", to: "क", priority: 10 }],
    }, null, 2);

    new Setting(containerEl)
      .setName("Candidate popup")
      .setDesc("Show local candidate choices while typing. When hidden, use Open candidate list for current word to open it manually.")
      .addToggle((toggle) => {
        toggle.setValue(settings.candidatePopup);
        toggle.onChange((value) => update((current) => ({ ...current, candidatePopup: value })));
      });

    new Setting(containerEl)
      .setName("Candidate navigation keys")
      .setDesc("Let this popup use arrows, Tab and gated 1–5 keys. Disable for host completion, snippets or editor shortcut conflicts.")
      .addToggle((toggle) => {
        toggle.setValue(settings.candidateNavigationKeys);
        toggle.onChange((value) => update((current) => ({ ...current, candidateNavigationKeys: value })));
      });

    new Setting(containerEl)
      .setName("Candidate number keys")
      .setDesc("Direct number selection is optional; navigation-first is the safer default.")
      .addDropdown((dropdown) => {
        dropdown.addOption("after-navigation", "After candidate navigation");
        dropdown.addOption("direct", "Direct 1–5 selection");
        dropdown.setValue(settings.candidateNumberMode);
        dropdown.onChange((value) => {
          if (value !== "after-navigation" && value !== "direct") return;
          update((current) => ({ ...current, candidateNumberMode: value }));
        });
      });

    new Setting(containerEl)
      .setName("Smart Backspace")
      .setDesc("Allow Backspace to recover the latest conversion after its delimiter is removed.")
      .addToggle((toggle) => {
        toggle.setValue(settings.smartBackspace);
        toggle.onChange((value) => update((current) => ({ ...current, smartBackspace: value })));
      });

    let diagnosticsPreview: HTMLTextAreaElement;
    new Setting(containerEl)
      .setName("Local diagnostics")
      .setDesc("Off by default. When enabled, only aggregate counts and timings stay in memory. No words, candidates or note paths are recorded.")
      .addToggle((toggle) => {
        toggle.setValue(settings.diagnostics);
        toggle.onChange((value) => {
          update((current) => ({ ...current, diagnostics: value }));
          for (const button of Array.from(containerEl.querySelectorAll<HTMLButtonElement>(".lipi-diagnostics-controls button"))) button.disabled = !value;
          if (!value) diagnosticsPreview.value = this.plugin.resources?.diagnosticsPreview() ?? "{}";
        });
      });

    diagnosticsPreview = containerEl.createEl("textarea", { cls: "lipi-diagnostics-preview" });
    diagnosticsPreview.readOnly = true;
    diagnosticsPreview.setAttribute("aria-label", "Local diagnostics preview");
    diagnosticsPreview.value = this.plugin.resources?.diagnosticsPreview() ?? "{\n  \"schemaVersion\": 1,\n  \"events\": []\n}";
    const diagnosticsControls = new Setting(containerEl).setName("Diagnostics export");
    diagnosticsControls.settingEl.addClass("lipi-diagnostics-controls");
    diagnosticsControls.addButton((button) => {
      button.setButtonText("Refresh preview");
      button.setDisabled(!this.plugin.settings.diagnostics);
      button.onClick(() => {
        diagnosticsPreview.value = this.plugin.resources?.diagnosticsPreview() ?? "{}";
      });
    });
    diagnosticsControls.addButton((button) => {
      button.setButtonText("Clear");
      button.setDisabled(!this.plugin.settings.diagnostics);
      button.onClick(() => {
        this.plugin.resources?.clearDiagnostics();
        diagnosticsPreview.value = this.plugin.resources?.diagnosticsPreview() ?? "{}";
      });
    });
    diagnosticsControls.addButton((button) => {
      button.setButtonText("Export JSON");
      button.setDisabled(!this.plugin.settings.diagnostics);
      button.onClick(() => this.exportDiagnostics(diagnosticsPreview));
    });

    if (this.plugin.hasRecoveryBackup) {
      containerEl.createEl("h3", { text: "Preserved settings backup" });
      containerEl.createEl("p", {
        text: this.plugin.recoveryDescription,
      });
      new Setting(containerEl)
        .setName("Backup data")
        .setDesc("Copy this data somewhere safe before clearing the preserved backup.")
        .addTextArea((area) => {
          area.setValue(this.plugin.recoveryBackupText);
          area.inputEl.readOnly = true;
        });
      new Setting(containerEl)
        .setName("Clear preserved backup")
        .setDesc("This removes only the backup copy; current settings stay active.")
        .addButton((button) => {
          button.setButtonText("Clear backup");
          button.setWarning();
          button.setDisabled(this.plugin.settingsPersistenceBlocked);
          if (this.plugin.settingsPersistenceBlocked) {
            button.setTooltip("Stored data could not be read, so it is protected from overwrite.");
          }
          button.onClick(() => {
            void this.plugin.clearRecoveryBackup().then(() => this.display()).catch(() => {
              new Notice("The backup could not be cleared.");
            });
          });
        });
    }
  }

  hide(): void {
    this.plugin.resources?.setOwner(this.practiceOwner, null);
    this.refreshPractice = undefined;
    super.hide();
  }

  private renderPracticeField(containerEl: HTMLElement, initialLanguage: NativeLanguage): void {
    const practice = containerEl.createDiv({ cls: "lipi-practice" });
    practice.createEl("h3", { text: "Local practice" });
    practice.createEl("p", {
      text: "Try one Roman word and preview a local candidate when the selected pack has a match. This field is isolated from your notes and makes no network requests.",
    });

    const languageLabel = practice.createEl("label", { text: "Practice language" });
    const language = practice.createEl("select", { cls: "lipi-practice-language" });
    language.setAttribute("aria-label", "Practice language");
    for (const item of LANGUAGES) {
      if (item === "en") continue;
      const option = language.createEl("option", { value: item, text: `${LANGUAGE_NAMES[item]} (${LANGUAGE_LABELS[item]})` });
      if (item === initialLanguage) option.selected = true;
    }
    languageLabel.htmlFor = language.id || "lipi-practice-language";
    if (!language.id) language.id = "lipi-practice-language";

    const inputLabel = practice.createEl("label", { text: "Type a Roman word" });
    const input = practice.createEl("input", { type: "text", cls: "lipi-practice-input" });
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("aria-label", "Type one Roman word to practice");
    inputLabel.htmlFor = input.id || "lipi-practice-input";
    if (!input.id) input.id = "lipi-practice-input";

    const candidateList = practice.createDiv({ cls: "lipi-practice-candidates" });
    const preview = practice.createDiv({ cls: "lipi-practice-preview" });
    preview.createEl("span", { text: "Preview: " });
    const previewText = preview.createEl("b", { text: "—", attr: { dir: "auto" } });
    const engine = this.plugin.resources;
    engine?.setOwner(this.practiceOwner, initialLanguage);

    const showPractice = (): void => {
      candidateList.replaceChildren();
      previewText.textContent = "—";
      const raw = input.value.trim();
      if (!raw) {
        candidateList.createEl("p", { text: "Local candidates appear here as you type." });
        previewText.textContent = "—";
        return;
      }

      let suggestions: readonly Candidate[] = [];
      try {
        suggestions = engine?.suggest({ language: language.value as NativeLanguage, raw, limit: 5 }) ?? [];
      } catch {
        // Practice stays fail-safe and local when a bundled lookup is unavailable.
      }
      if (suggestions.length === 0) {
        const status = engine?.status(language.value as NativeLanguage).status;
        candidateList.createEl("p", {
          text: status === "preparing"
            ? "Preparing this language pack. New typing in notes stays Latin while it loads."
            : status === "failed"
              ? "This pack is disabled after an initialization failure. Retry it in Language packs."
              : status === "unavailable"
                ? "No compiled pack is bundled for this language yet. You can keep the English text."
                : "No local candidate for this spelling. You can keep the English text.",
        });
      } else {
        const list = candidateList.createDiv({ cls: "lipi-practice-options" });
        suggestions.forEach((candidate, index) => {
          const choice = list.createEl("button", { text: candidate.text, cls: "lipi-practice-choice" });
          choice.type = "button";
          choice.setAttribute("lang", language.value);
          choice.setAttribute("dir", "auto");
          choice.setAttribute("aria-label", `Preview candidate ${index + 1}: ${candidate.text}`);
          choice.addEventListener("click", () => { previewText.textContent = candidate.text; });
        });
      }

      const keep = candidateList.createEl("button", { text: `Keep English: ${raw}`, cls: "lipi-practice-keep" });
      keep.type = "button";
      keep.addEventListener("click", () => { previewText.textContent = raw; });
    };

    input.addEventListener("input", showPractice);
    language.addEventListener("change", () => {
      engine?.setOwner(this.practiceOwner, language.value as NativeLanguage);
      showPractice();
    });
    this.refreshPractice = showPractice;
    showPractice();
  }

  refreshPackStatuses(): void {
    const engine = this.plugin.resources;
    for (const [language, element] of this.packStatusEls) {
      const status = engine?.status(language).status ?? "unavailable";
      element.textContent = status === "ready" ? "Ready offline"
        : status === "preparing" ? "Preparing; typing stays Latin"
          : status === "failed" ? "Disabled after an engine error"
            : status === "idle" ? "Bundled; not prepared"
              : "No compiled pack bundled";
      const retry = element.parentElement?.querySelector("button");
      if (retry) (retry as HTMLButtonElement).disabled = status !== "failed";
    }
    this.refreshPractice?.();
  }

  private exportDiagnostics(preview: HTMLTextAreaElement): void {
    if (!this.plugin.settings.diagnostics) return;
    const text = this.plugin.resources?.diagnosticsPreview() ?? "{}";
    preview.value = text;
    try {
      const blob = new Blob([text], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = preview.ownerDocument.createElement("a");
      link.href = url;
      link.download = "lipi-diagnostics.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      new Notice("Aggregate diagnostics exported. Review the file before sharing it.");
    } catch {
      new Notice("Diagnostics could not be exported in this environment. The preview remains available to copy.");
    }
  }
}
