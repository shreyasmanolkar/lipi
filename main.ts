import { Notice, Plugin } from "./host-api.ts";
import { phoneticTypingView } from "./editor/phonetic-typing-view.ts";
import {
  editorSettingsExtension,
  reconfigureEditorSettings,
} from "./editor/editor-settings.ts";
import {
  createDefaultSettings,
  loadSettingsData,
  serializeSettingsData,
  validateSettings,
  type PluginSettings,
} from "./settings.ts";
import { PhoneticTypingSettingsTab } from "./ui/settings-tab.ts";

export default class PhoneticTypingPlugin extends Plugin {
  settings: PluginSettings = createDefaultSettings();
  hasRecoveryBackup = false;
  recoveryDescription = "";
  private recoveryData: unknown;
  private settingsTab?: PhoneticTypingSettingsTab;
  private saveQueue: Promise<void> = Promise.resolve();
  private storageUnreadable = false;

  get recoveryBackupText(): string {
    try {
      return JSON.stringify(this.recoveryData, null, 2) ?? "null";
    } catch {
      return "The preserved value could not be displayed as JSON.";
    }
  }

  get settingsPersistenceBlocked(): boolean {
    return this.storageUnreadable;
  }

  async onload(): Promise<void> {
    let loaded;
    try {
      loaded = loadSettingsData(await this.loadData());
    } catch {
      this.storageUnreadable = true;
      loaded = {
        settings: createDefaultSettings(),
        source: "invalid" as const,
        recoveryData: { note: "Obsidian could not parse the stored settings data." },
        needsSave: false,
      };
      this.recoveryDescription = "Obsidian could not parse the stored data. A recovery note is shown below; the original bytes are not available through loadData().";
    }

    this.settings = loaded.settings;
    if (Object.prototype.hasOwnProperty.call(loaded, "recoveryData")) {
      this.hasRecoveryBackup = true;
      this.recoveryData = loaded.recoveryData;
      if (!this.recoveryDescription) {
        this.recoveryDescription = loaded.source === "invalid"
          ? "Saved settings were invalid or from an unsupported version. Safe defaults are active, and the original parsed data is preserved below."
          : "The previous settings data is retained below as a migration backup.";
      }
    }

    this.registerEditorExtension([
      editorSettingsExtension(this.settings),
      phoneticTypingView,
    ]);
    this.settingsTab = new PhoneticTypingSettingsTab(this.app, this);
    this.addSettingTab(this.settingsTab);

    if (loaded.needsSave) {
      try {
        await this.persistSettings();
      } catch {
        new Notice("Settings were migrated in memory, but the migration backup could not be saved.");
      }
    }
    if (loaded.source === "invalid") {
      new Notice("Phonetic Typing loaded safe defaults. Review the preserved settings backup.");
    }
  }

  async updateSettings(next: PluginSettings): Promise<void> {
    const validated = validateSettings(next);
    if (!validated) throw new TypeError("Settings did not pass validation");

    this.settings = validated;
    // CM6 reconfiguration applies settings to open panes without changing docs.
    reconfigureEditorSettings(validated);
    await this.persistSettings();
  }

  async clearRecoveryBackup(): Promise<void> {
    const previousBackup = this.recoveryData;
    const previousDescription = this.recoveryDescription;
    this.hasRecoveryBackup = false;
    this.recoveryData = undefined;
    this.recoveryDescription = "";
    try {
      await this.persistSettings();
    } catch (error) {
      this.hasRecoveryBackup = true;
      this.recoveryData = previousBackup;
      this.recoveryDescription = previousDescription;
      throw error;
    }
  }

  onunload(): void {
    // Reset the module-scoped defaults before Obsidian removes the extension.
    // ViewPlugin.destroy unregisters each pane instance from the live-view set.
    reconfigureEditorSettings(createDefaultSettings());
    this.settingsTab?.hide();
  }

  private persistSettings(): Promise<void> {
    if (this.storageUnreadable) {
      return Promise.reject(new Error("Stored settings could not be read; refusing to overwrite them."));
    }
    const envelope = serializeSettingsData(
      this.settings,
      this.hasRecoveryBackup ? this.recoveryData : undefined,
    );
    const write = this.saveQueue.catch(() => undefined).then(() => this.saveData(envelope));
    this.saveQueue = write;
    return write;
  }
}
