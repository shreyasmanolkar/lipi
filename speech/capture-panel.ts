import type { SpeechInsertionTarget } from "./insertion.ts";
import { SpeechCaptureRun, type SpeechRunUpdate } from "./capture-run.ts";
import {
  availabilityLabel,
  createLocalRecognition,
  inspectSpeechCapability,
  speechCapabilitySummary,
} from "./runtime.ts";
import type { SpeechCapability, SpeechPermissionStatusLike, SpeechRuntimeScope } from "./types.ts";
import type { EditorSessions } from "../editor/phonetic-typing-view.ts";
import { LANGUAGE_LABELS, LANGUAGE_NAMES } from "../ui/editor-indicator.ts";

export class SpeechCapturePanel {
  private readonly sessions: EditorSessions;
  private target?: SpeechInsertionTarget;
  private root?: HTMLElement;
  private statusEl?: HTMLElement;
  private capabilityEl?: HTMLElement;
  private networkEl?: HTMLElement;
  private interimEl?: HTMLElement;
  private consentInput?: HTMLInputElement;
  private recordButton?: HTMLButtonElement;
  private stopButton?: HTMLButtonElement;
  private cancelButton?: HTMLButtonElement;
  private capability?: SpeechCapability;
  private run?: SpeechCaptureRun<SpeechInsertionTarget>;
  private permissionStatus?: SpeechPermissionStatusLike;
  private permissionListener?: EventListener;
  private ownerWindow?: Window;
  private ownerDocument?: Document;
  private invalidated = false;
  private committing = false;
  private terminal = false;
  private probeTimer?: ReturnType<typeof setTimeout>;

  constructor(sessions: EditorSessions) {
    this.sessions = sessions;
  }

  open(target: SpeechInsertionTarget): void {
    this.close(false);
    this.target = target;
    this.invalidated = false;
    this.terminal = false;
    const document = target.view.dom.ownerDocument;
    const ownerWindow = document.defaultView;
    if (!ownerWindow || !document.body) return;
    this.ownerDocument = document;
    this.ownerWindow = ownerWindow;

    const root = document.createElement("section");
    root.className = "lipi-speech-overlay";
    root.setAttribute("role", "region");
    root.setAttribute("aria-label", "Speech capture");

    const heading = document.createElement("h2");
    heading.textContent = "Speech capture";
    heading.tabIndex = -1;
    root.append(heading);

    const capability = document.createElement("p");
    capability.className = "lipi-speech-capability";
    capability.setAttribute("role", "status");
    capability.setAttribute("aria-live", "polite");
    capability.textContent = "Checking on-device speech and microphone capability…";
    root.append(capability);
    this.capabilityEl = capability;

    const network = document.createElement("p");
    network.className = "lipi-speech-network";
    root.append(network);
    this.networkEl = network;

    const privacy = document.createElement("p");
    privacy.className = "lipi-speech-privacy";
    privacy.textContent = "Audio upload: none. This capture requires on-device recognition; Lipi has no remote speech provider or fallback.";
    root.append(privacy);

    const consentLabel = document.createElement("label");
    consentLabel.className = "lipi-speech-consent";
    const consent = document.createElement("input");
    consent.type = "checkbox";
    consentLabel.append(consent, document.createTextNode(" I consent to microphone access for this recording."));
    root.append(consentLabel);
    this.consentInput = consent;

    const interim = document.createElement("p");
    interim.className = "lipi-speech-interim";
    interim.setAttribute("aria-live", "off");
    interim.textContent = "Interim recognition appears here and is not inserted.";
    root.append(interim);
    this.interimEl = interim;

    const status = document.createElement("p");
    status.className = "lipi-speech-status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    root.append(status);
    this.statusEl = status;

    const controls = document.createElement("div");
    controls.className = "lipi-speech-controls";
    const record = document.createElement("button");
    record.type = "button";
    record.textContent = "Record";
    record.disabled = true;
    const stop = document.createElement("button");
    stop.type = "button";
    stop.textContent = "Stop and insert final text";
    stop.hidden = true;
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    controls.append(record, stop, cancel);
    root.append(controls);
    this.recordButton = record;
    this.stopButton = stop;
    this.cancelButton = cancel;

    record.addEventListener("click", () => this.startRecording());
    stop.addEventListener("click", () => this.run?.stop());
    cancel.addEventListener("click", () => this.close(true));
    consent.addEventListener("change", () => this.refreshRecordButton());
    consent.addEventListener("change", () => {
      if (!consent.checked) this.run?.cancel("Microphone consent was withdrawn. Nothing was inserted.");
    });
    document.body.append(root);
    heading.focus();
    this.root = root;
    this.updateNetwork();
    ownerWindow.addEventListener("online", this.updateNetwork);
    ownerWindow.addEventListener("offline", this.updateNetwork);
    this.setStatus("Speech capability is being checked. No microphone is requested yet.");
    void this.inspect(target, ownerWindow as unknown as SpeechRuntimeScope);
  }

  cancelForOwnerChange(message = "The active note or editor changed. Recording stopped; nothing was inserted."): void {
    if (!this.target) return;
    this.invalidated = true;
    this.run?.cancel(message);
    this.recordButton && (this.recordButton.disabled = true);
    this.setStatus(message);
  }

  onEditorUpdate(view: object): void {
    if (!this.target || view !== this.target.view || this.committing || this.invalidated) return;
    if (!this.sessions.isSpeechTargetCurrent(this.target)) {
      this.cancelForOwnerChange("The document, caret, or insertion context changed. Recording stopped; nothing was inserted.");
    }
  }

  dispose(): void {
    this.close(false);
  }

  private async inspect(target: SpeechInsertionTarget, scope: SpeechRuntimeScope): Promise<void> {
    let capability: SpeechCapability;
    let probeTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      const probe = inspectSpeechCapability(scope, target.language);
      const timeout = new Promise<never>((_resolve, reject) => {
        probeTimer = globalThis.setTimeout(() => reject(new Error("Speech capability check timed out")), 8_000);
        this.probeTimer = probeTimer;
      });
      capability = await Promise.race([probe, timeout]);
    } catch {
      if (this.target === target && this.root) this.setStatus("Speech capability could not be checked before timeout. Nothing was recorded.");
      return;
    } finally {
      if (probeTimer !== undefined) globalThis.clearTimeout(probeTimer);
      if (this.probeTimer === probeTimer) this.probeTimer = undefined;
    }
    if (this.target !== target || !this.root) return;
    if (!this.sessions.isSpeechTargetCurrent(target)) {
      this.cancelForOwnerChange("The editor, file, or caret changed. Close this panel and start again.");
      return;
    }

    this.capability = capability;
    this.permissionStatus = capability.permissionStatus;
    this.capabilityEl!.textContent = `${LANGUAGE_NAMES[target.language]} (${LANGUAGE_LABELS[target.language]}, ${capability.locale}), local availability ${availabilityLabel(capability.availability)}. ${speechCapabilitySummary(capability)}`;
    this.permissionListener = () => {
      if (!this.permissionStatus) return;
      if (this.permissionStatus.state === "denied") {
        this.capability = { ...this.capability!, permission: "denied", canRecord: false };
        this.run?.permissionLost();
        this.setStatus("Microphone permission was denied or revoked. Nothing was inserted.");
      }
      this.refreshRecordButton();
    };
    this.permissionStatus?.addEventListener("change", this.permissionListener);
    this.refreshRecordButton();
    this.setStatus(capability.canRecord
      ? "Review the on-device and microphone details, consent, then select Record."
      : "Recording is unavailable until this runtime proves an installed on-device locale and microphone access.");
  }

  private startRecording(): void {
    const target = this.target;
    const capability = this.capability;
    const window = this.ownerWindow;
    if (!target || !capability || !window || !this.consentInput?.checked || !capability.canRecord || this.invalidated) return;
    if (!this.sessions.isSpeechTargetCurrent(target)) {
      this.cancelForOwnerChange("The insertion point changed. Nothing was recorded.");
      return;
    }
    const recognition = createLocalRecognition(window as unknown as SpeechRuntimeScope, capability);
    if (!recognition) {
      this.setStatus("The local recognition capability changed. Reopen this panel to check again.");
      this.recordButton!.disabled = true;
      return;
    }

    this.attachRecordingGuards(target);
    this.run = new SpeechCaptureRun(recognition, target, {
      isTargetCurrent: (captured) => this.sessions.isSpeechTargetCurrent(captured) && !this.invalidated,
      commit: (captured, transcript) => {
        this.committing = true;
        try { return this.sessions.commitSpeechTarget(captured, transcript); }
        finally { this.committing = false; }
      },
      onUpdate: (update) => this.renderRunUpdate(update),
      onFinished: () => {
        this.run = undefined;
        this.terminal = true;
        this.detachRecordingGuards();
        this.detachPermissionListener();
        this.refreshRecordButton();
      },
    });
    this.recordButton!.disabled = true;
    this.stopButton!.hidden = false;
    this.cancelButton!.textContent = "Cancel";
    this.run.start();
  }

  private renderRunUpdate(update: SpeechRunUpdate): void {
    this.setStatus(update.message);
    if (this.interimEl) this.interimEl.textContent = update.interim || "Interim recognition appears here and is not inserted.";
    const active = update.phase === "starting" || update.phase === "recording" || update.phase === "stopping";
    if (this.recordButton) this.recordButton.disabled = true;
    if (this.stopButton) this.stopButton.hidden = !active || update.phase === "stopping";
    if (this.cancelButton) this.cancelButton.textContent = update.phase === "inserted" ? "Close" : "Cancel";
  }

  private refreshRecordButton(): void {
    if (!this.recordButton) return;
    this.recordButton.disabled = !this.capability?.canRecord || !this.consentInput?.checked ||
      this.invalidated || this.terminal || Boolean(this.run);
    this.networkEl?.setAttribute("aria-label", `Network status: ${this.currentNetworkLabel()}`);
  }

  private currentNetworkLabel(): string {
    const online = this.ownerWindow?.navigator.onLine;
    return online === true ? "online" : online === false ? "offline" : "unknown";
  }

  private readonly updateNetwork = (): void => {
    if (!this.networkEl) return;
    this.networkEl.textContent = `Network: ${this.currentNetworkLabel()}. Lipi does not switch to a network recognizer.`;
  };

  private setStatus(message: string): void {
    if (this.statusEl) this.statusEl.textContent = message;
  }

  private attachRecordingGuards(target: SpeechInsertionTarget): void {
    const document = this.ownerDocument;
    const window = this.ownerWindow;
    if (!document || !window) return;
    window.addEventListener("blur", this.onWindowBlur);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    document.addEventListener("pointerdown", this.onOutsidePointer, true);
    document.addEventListener("focusin", this.onFocusIn, true);
    if (document.visibilityState === "hidden") this.run?.cancel("The app is in the background. Recording stopped; nothing was inserted.");
    if (!this.sessions.isSpeechTargetCurrent(target)) this.cancelForOwnerChange();
  }

  private detachRecordingGuards(): void {
    const document = this.ownerDocument;
    const window = this.ownerWindow;
    window?.removeEventListener("blur", this.onWindowBlur);
    document?.removeEventListener("visibilitychange", this.onVisibilityChange);
    document?.removeEventListener("pointerdown", this.onOutsidePointer, true);
    document?.removeEventListener("focusin", this.onFocusIn, true);
  }

  private readonly onWindowBlur = (): void => {
    this.run?.cancel("The app lost focus. Recording stopped; nothing was inserted.");
  };

  private readonly onVisibilityChange = (): void => {
    if (this.ownerDocument?.visibilityState === "hidden") {
      this.run?.cancel("The app moved to the background. Recording stopped; nothing was inserted.");
    }
  };

  private readonly onOutsidePointer = (event: Event): void => {
    const node = event.target as Node | null;
    if (!node || typeof node.nodeType !== "number") return;
    if (this.root?.contains(node) || this.target?.view.dom.contains(node)) return;
    this.run?.cancel("Focus left the speech capture and editor. Recording stopped; nothing was inserted.");
  };

  private readonly onFocusIn = (event: FocusEvent): void => {
    const node = event.target as Node | null;
    if (!node || typeof node.nodeType !== "number") return;
    if (this.root?.contains(node) || this.target?.view.dom.contains(node)) return;
    this.run?.cancel("Focus left the speech capture and editor. Recording stopped; nothing was inserted.");
  };

  private detachPermissionListener(): void {
    if (this.permissionStatus && this.permissionListener) {
      this.permissionStatus.removeEventListener("change", this.permissionListener);
    }
    this.permissionStatus = undefined;
    this.permissionListener = undefined;
  }

  private close(cancel: boolean): void {
    const target = this.target;
    if (cancel) {
      this.run?.cancel();
      if (target) this.sessions.focusSpeechTarget(target);
    }
    else this.run?.cancel("Speech capture closed. Nothing was inserted.");
    this.run = undefined;
    this.detachRecordingGuards();
    this.detachPermissionListener();
    this.ownerWindow?.removeEventListener("online", this.updateNetwork);
    this.ownerWindow?.removeEventListener("offline", this.updateNetwork);
    if (this.probeTimer !== undefined) globalThis.clearTimeout(this.probeTimer);
    this.probeTimer = undefined;
    this.root?.remove();
    this.root = undefined;
    this.statusEl = undefined;
    this.capabilityEl = undefined;
    this.networkEl = undefined;
    this.interimEl = undefined;
    this.consentInput = undefined;
    this.recordButton = undefined;
    this.stopButton = undefined;
    this.cancelButton = undefined;
    this.capability = undefined;
    this.target = undefined;
    this.ownerDocument = undefined;
    this.ownerWindow = undefined;
    this.invalidated = false;
    this.committing = false;
    this.terminal = false;
  }
}
