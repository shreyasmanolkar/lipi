import { apiVersion, editorInfoField, MarkdownView, Menu, Notice, Platform, Plugin } from "./host-api.ts";
import { EditorSessions } from "./editor/phonetic-typing-view.ts";
import {
  createDefaultSettings,
  loadSettingsData,
  serializeSettingsData,
  validateSettings,
  LANGUAGES,
  type NativeLanguage,
  type PluginSettings,
} from "./settings.ts";
import { PhoneticTypingSettingsTab } from "./ui/settings-tab.ts";
import { LANGUAGE_NAMES } from "./ui/editor-indicator.ts";
import { BUNDLED_PACKS } from "./engine/bundled-packs.ts";
import { createManagedLocalEngine, type ManagedLocalEngine } from "./engine/pack-runtime.ts";
import { SpeechCapturePanel } from "./speech/capture-panel.ts";

export default class PhoneticTypingPlugin extends Plugin {
  settings: PluginSettings = createDefaultSettings();
  hasRecoveryBackup = false;
  recoveryDescription = "";
  private recoveryData: unknown;
  private editorSessions?: EditorSessions;
  private speechCapture?: SpeechCapturePanel;
  private settingsTab?: PhoneticTypingSettingsTab;
  private packEngine?: ManagedLocalEngine;
  private unsubscribePackStatus?: () => void;
  private statusPill?: HTMLElement;
  private ribbonIcon?: HTMLElement;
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

  get resources(): ManagedLocalEngine | undefined {
    return this.packEngine;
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
    this.packEngine = createManagedLocalEngine(BUNDLED_PACKS);
    this.packEngine.setDiagnosticsEnabled(this.settings.diagnostics);
    if (Object.prototype.hasOwnProperty.call(loaded, "recoveryData")) {
      this.hasRecoveryBackup = true;
      this.recoveryData = loaded.recoveryData;
      if (!this.recoveryDescription) {
        this.recoveryDescription = loaded.source === "invalid"
          ? "Saved settings were invalid or from an unsupported version. Safe defaults are active, and the original parsed data is preserved below."
          : "The previous settings data is retained below as a migration backup.";
      }
    }

    this.editorSessions = new EditorSessions(this.settings, {
      editorOf: (state) => state.field(editorInfoField, false)?.editor ?? null,
      fileOf: (state) => state.field(editorInfoField, false)?.file ?? null,
      activeEditor: () => {
        const view = this.app.workspace.getActiveViewOfType(MarkdownView);
        return view?.getMode() === "source" && view.file ? view.editor : null;
      },
    }, apiVersion, this.packEngine, Platform.isMobile);
    this.speechCapture = new SpeechCapturePanel(this.editorSessions);
    this.editorSessions.setOnSpeechTargetInvalidated((view) => this.speechCapture?.onEditorUpdate(view));
    this.registerEditorExtension(this.editorSessions.extension);

    this.addRibbonControls();
    if (Platform.isDesktop) this.addDesktopStatusPill();
    this.editorSessions.setOnChange(() => this.refreshStatusPill());
    this.refreshStatusPill();

    this.addCommand({
      id: "toggle-transliteration",
      name: "Toggle transliteration",
      checkCallback: (checking) => this.runActiveCommand(checking,
        () => this.editorSessions?.canToggleActive() ?? false,
        () => this.editorSessions?.toggleActive() ?? false),
    });
    this.addCommand({
      id: "choose-language",
      name: "Choose language",
      checkCallback: (checking) => this.runActiveCommand(checking,
        () => this.editorSessions?.canToggleActive() ?? false,
        () => { this.openLanguageChooser(); return true; }),
    });
    this.addCommand({
      id: "cycle-enabled-languages",
      name: "Cycle enabled languages",
      checkCallback: (checking) => this.runActiveCommand(checking,
        () => this.editorSessions?.canCycleLanguagesActive() ?? false,
        () => this.editorSessions?.cycleLanguagesActive() ?? false),
    });
    this.addCommand({
      id: "set-english",
      name: "Set English",
      checkCallback: (checking) => this.runActiveCommand(checking,
        () => this.editorSessions?.canToggleActive() ?? false,
        () => this.editorSessions?.setEnglishActive() ?? false),
    });
    for (const language of LANGUAGES) {
      if (language === "en") continue;
      const nativeLanguage = language as NativeLanguage;
      this.addCommand({
        id: `set-language-${nativeLanguage}`,
        name: `Set ${LANGUAGE_NAMES[nativeLanguage]}`,
        checkCallback: (checking) => this.runActiveCommand(checking,
          () => this.editorSessions?.canSetLanguageActive(nativeLanguage) ?? false,
          () => this.editorSessions?.setLanguageActive(nativeLanguage) ?? false),
      });
    }
    this.addCommand({
      id: "keep-current-word-in-english",
      name: "Keep current word in English",
      checkCallback: (checking) => this.runActiveCommand(checking,
        () => this.editorSessions?.canKeepEnglishActive() ?? false,
        () => this.editorSessions?.keepEnglishActive() ?? false),
    });
    this.addCommand({
      id: "revert-last-conversion",
      name: "Revert last conversion",
      checkCallback: (checking) => this.runActiveCommand(checking,
        () => this.editorSessions?.canRevertLastConversionActive() ?? false,
        () => this.editorSessions?.revertLastConversionActive() ?? false),
    });
    this.addCommand({
      id: "literal-next-token",
      name: "Literal next token",
      checkCallback: (checking) => this.runActiveCommand(checking,
        () => this.editorSessions?.canMarkLiteralNextActive() ?? false,
        () => this.editorSessions?.markLiteralNextActive() ?? false),
    });
    this.addCommand({
      id: "open-settings",
      name: "Open settings",
      callback: () => this.openPluginSettings(),
    });
    this.addCommand({
      id: "open-candidate-list",
      name: "Open candidate list for current word",
      checkCallback: (checking) => {
        const available = this.editorSessions?.canOpenCandidatesActive() ?? false;
        if (checking || !available) return available;
        return this.editorSessions?.openCandidatesActive() ?? false;
      },
    });
    this.addCommand({
      id: "start-speech-capture",
      name: "Start speech capture (on-device)",
      checkCallback: (checking) => this.runActiveCommand(checking,
        () => this.editorSessions?.canCaptureSpeechActive() ?? false,
        () => {
          const target = this.editorSessions?.captureSpeechTarget();
          if (!target) {
            new Notice("Speech capture needs an editable caret in ordinary Markdown prose.");
            return false;
          }
          this.speechCapture?.open(target);
          return true;
        }),
    });
    const syncEditorFiles = () => {
      this.editorSessions?.syncFiles();
      this.speechCapture?.cancelForOwnerChange();
      this.refreshStatusPill();
    };
    this.registerEvent(this.app.workspace.on("file-open", syncEditorFiles));
    this.registerEvent(this.app.workspace.on("active-leaf-change", syncEditorFiles));
    this.settingsTab = new PhoneticTypingSettingsTab(this.app, this);
    this.addSettingTab(this.settingsTab);
    this.unsubscribePackStatus = this.packEngine.onStatusChange(() => this.settingsTab?.refreshPackStatuses());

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
    this.packEngine?.setDiagnosticsEnabled(validated.diagnostics);
    // CM6 reconfiguration applies settings to open panes without changing docs.
    this.editorSessions?.reconfigure(validated);
    await this.persistSettings();
  }

  enableLanguageInActiveEditor(language: NativeLanguage): boolean {
    return this.editorSessions?.setLanguageActive(language) ?? false;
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
    this.speechCapture?.dispose();
    this.speechCapture = undefined;
    this.editorSessions?.dispose();
    this.editorSessions = undefined;
    this.unsubscribePackStatus?.();
    this.unsubscribePackStatus = undefined;
    this.packEngine?.dispose();
    this.packEngine = undefined;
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

  private runActiveCommand(checking: boolean, available: () => boolean, action: () => boolean): boolean {
    const canRun = available();
    if (checking || !canRun) return canRun;
    return action();
  }

  private addRibbonControls(): void {
    this.ribbonIcon = this.addRibbonIcon("languages", "Toggle transliteration", (event) => {
      this.editorSessions?.toggleActive();
      this.refreshStatusPill();
      if (!this.editorSessions?.canToggleActive()) new Notice("Open an editable Markdown note to use transliteration.");
    });
    this.ribbonIcon.setAttr("aria-label", "Toggle transliteration");
    this.registerDomEvent(this.ribbonIcon, "contextmenu", (event) => {
      event.preventDefault();
      this.openLanguageChooser(event);
    });
  }

  private addDesktopStatusPill(): void {
    const pill = this.addStatusBarItem();
    this.statusPill = pill;
    pill.addClass("lipi-status-pill");
    pill.setAttr("role", "button");
    pill.setAttr("tabindex", "0");
    pill.setAttr("aria-label", "Phonetic Typing language status");
    this.registerDomEvent(pill, "click", () => { this.editorSessions?.toggleActive(); });
    this.registerDomEvent(pill, "keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      this.editorSessions?.toggleActive();
    });
    this.registerDomEvent(pill, "contextmenu", (event) => {
      event.preventDefault();
      this.openLanguageChooser(event);
    });
  }

  private refreshStatusPill(): void {
    const indicator = this.editorSessions?.activeIndicator() ?? null;
    if (this.statusPill) {
      this.statusPill.hidden = !indicator;
      if (indicator) {
        this.statusPill.setText(indicator.label);
        this.statusPill.setAttr("aria-label", indicator.title);
        this.statusPill.setAttr("title", `${indicator.title} Right-click to choose a language.`);
        this.statusPill.toggleClass("lipi-status-enabled", indicator.enabled);
        this.statusPill.toggleClass("lipi-status-paused", indicator.pauseText !== null);
      }
    }
    if (this.ribbonIcon) {
      const title = indicator
        ? `${indicator.title} Click to toggle; right-click to choose a language.`
        : "Toggle transliteration in the active Markdown editor";
      this.ribbonIcon.setAttr("aria-label", title);
      this.ribbonIcon.setAttr("title", title);
    }
  }

  private openLanguageChooser(event?: MouseEvent): void {
    const sessions = this.editorSessions;
    const mode = sessions?.activeMode();
    if (!mode) {
      new Notice("Open an editable Markdown note to choose a language.");
      return;
    }
    const menu = new Menu();
    menu.addItem((item) => item
      .setTitle("English (EN)")
      .setChecked(!mode.enabled)
      .onClick(() => { sessions?.setEnglishActive(); }));
    for (const language of this.settings.enabledLanguages) {
      menu.addItem((item) => item
        .setTitle(`${LANGUAGE_NAMES[language]} (${language === "hi" ? "हिन्दी" : language === "mr" ? "मराठी" : language === "ta" ? "தமிழ்" : "বাংলা"})`)
        .setChecked(mode.enabled && mode.language === language)
        .onClick(() => { sessions?.setLanguageActive(language); }));
    }
    if (event) menu.showAtMouseEvent(event);
    else {
      const document = sessions?.activeOwnerDocument() ?? window.document;
      const ownerWindow = document.defaultView ?? window;
      menu.showAtPosition({ x: Math.round(ownerWindow.innerWidth / 2), y: Math.round(ownerWindow.innerHeight / 2) }, document);
    }
  }

  private openPluginSettings(): void {
    // Obsidian 1.8.7 exposes PluginSettingTab registration publicly, but not a typed
    // public method for opening a specific registered tab from a command.
    const app = this.app as typeof this.app & {
      setting?: { open(): void; openTabById(id: string): void };
    };
    if (!app.setting || typeof app.setting.open !== "function" || typeof app.setting.openTabById !== "function") {
      new Notice("Open Settings → Community plugins → Phonetic Typing.");
      return;
    }
    app.setting.open();
    app.setting.openTabById(this.manifest.id);
  }
}
