import { Notice, PluginSettingTab, Setting } from "../host-api.ts";
import type { App } from "../host-api.ts";
import type { BypassGroup, NativeLanguage, PluginSettings } from "../settings.ts";
import { BYPASS_GROUPS, LANGUAGES } from "../settings.ts";
import type PhoneticTypingPlugin from "../main.ts";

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

    new Setting(containerEl)
      .setName("Default native language")
      .setDesc("Used when a pane is configured to start in native mode.")
      .addDropdown((dropdown) => {
        for (const language of LANGUAGES) {
          if (language === "en") continue;
          dropdown.addOption(language, LANGUAGE_NAMES[language]);
        }
        dropdown.setValue(settings.defaultLanguage);
        dropdown.onChange((value) => {
          if (value === "en") return;
          update((current) => {
            const enabledLanguages = current.enabledLanguages.includes(value as NativeLanguage)
              ? current.enabledLanguages
              : [...current.enabledLanguages, value as NativeLanguage];
            return { ...current, defaultLanguage: value as NativeLanguage, enabledLanguages };
          });
        });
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

    new Setting(containerEl)
      .setName("Local diagnostics")
      .setDesc("Off by default. This preference will govern local aggregate diagnostics when resource controls are available.")
      .addToggle((toggle) => {
        toggle.setValue(settings.diagnostics);
        toggle.onChange((value) => update((current) => ({ ...current, diagnostics: value })));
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
}
