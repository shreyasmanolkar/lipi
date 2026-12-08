import type {
  SpeechErrorEventLike,
  SpeechResultEventLike,
  SpeechRecognitionPort,
} from "./types.ts";

export interface SpeechScheduler {
  setTimeout(callback: () => void, delay: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface SpeechRunUpdate {
  readonly phase: "starting" | "recording" | "stopping" | "inserted" | "failed" | "cancelled";
  readonly message: string;
  readonly interim: string;
}

export interface SpeechRunCallbacks<TTarget> {
  isTargetCurrent(target: TTarget): boolean;
  commit(target: TTarget, transcript: string): boolean;
  onUpdate(update: SpeechRunUpdate): void;
  onFinished(): void;
}

export interface SpeechRunTimeouts {
  readonly start: number;
  readonly recording: number;
  readonly stop: number;
}

const defaultScheduler: SpeechScheduler = {
  setTimeout: (callback, delay) => globalThis.setTimeout(callback, delay),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

const defaultTimeouts: SpeechRunTimeouts = { start: 15_000, recording: 120_000, stop: 5_000 };

export function validSpeechTranscript(value: string): string | null {
  const transcript = value.trim();
  if (!transcript || transcript.length > 20_000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(transcript)) return null;
  return transcript;
}

function errorMessage(error: string): string {
  if (error === "not-allowed" || error === "service-not-allowed") return "Microphone permission was denied or revoked. Nothing was inserted.";
  if (error === "audio-capture") return "The microphone is unavailable or in use. Nothing was inserted.";
  if (error === "network") return "Speech recognition reported a network error. Nothing was inserted.";
  if (error === "no-speech") return "No speech was recognized. Nothing was inserted.";
  if (error === "aborted") return "Recording was interrupted. Nothing was inserted.";
  return "Speech recognition failed. Nothing was inserted.";
}

export class SpeechCaptureRun<TTarget> {
  private readonly recognition: SpeechRecognitionPort;
  private readonly target: TTarget;
  private readonly callbacks: SpeechRunCallbacks<TTarget>;
  private closed = false;
  private stopRequested = false;
  private interim = "";
  private finalTranscript = "";
  private timer: unknown;
  private readonly scheduler: SpeechScheduler;
  private readonly timeouts: SpeechRunTimeouts;

  constructor(
    recognition: SpeechRecognitionPort,
    target: TTarget,
    callbacks: SpeechRunCallbacks<TTarget>,
    scheduler: SpeechScheduler = defaultScheduler,
    timeouts: SpeechRunTimeouts = defaultTimeouts,
  ) {
    this.recognition = recognition;
    this.target = target;
    this.callbacks = callbacks;
    this.scheduler = scheduler;
    this.timeouts = timeouts;
  }

  start(): void {
    if (this.closed) return;
    this.recognition.onstart = () => this.onStart();
    this.recognition.onresult = (event) => this.onResult(event);
    this.recognition.onerror = (event) => this.onError(event);
    this.recognition.onend = () => this.onEnd();
    this.update("starting", "Waiting for the host microphone permission request.");
    this.armTimeout(this.timeouts.start, () => this.fail("Microphone permission or speech startup timed out. Nothing was inserted."));
    try {
      this.recognition.start();
    } catch {
      this.fail("The microphone could not be started. Nothing was inserted.");
    }
  }

  stop(): void {
    if (this.closed || this.stopRequested) return;
    this.stopRequested = true;
    this.update("stopping", "Finishing recognition. Only final output can be inserted.");
    this.armTimeout(this.timeouts.stop, () => this.fail("Speech recognition did not finish before timeout. Nothing was inserted."));
    try {
      this.recognition.stop();
    } catch {
      this.fail("Speech recognition could not stop cleanly. Nothing was inserted.");
    }
  }

  cancel(message = "Recording cancelled. Nothing was inserted."): void {
    if (this.closed) return;
    this.finish("cancelled", message, true);
  }

  permissionLost(): void {
    this.fail("Microphone permission was lost. Nothing was inserted.");
  }

  private onStart(): void {
    if (this.closed || this.stopRequested) return;
    this.update("recording", "Recording. Speak, then select Stop to finish.");
    this.armTimeout(this.timeouts.recording, () => this.fail("Recording timed out. Nothing was inserted."));
  }

  private onResult(event: SpeechResultEventLike): void {
    if (this.closed) return;
    let finalText = "";
    let interimText = "";
    for (let index = 0; index < event.results.length; index++) {
      const result = event.results[index];
      const alternative = result?.[0];
      if (!alternative) continue;
      if (result.isFinal) finalText += alternative.transcript;
      else interimText += alternative.transcript;
    }
    this.finalTranscript = finalText;
    this.interim = interimText;
    this.callbacks.onUpdate({
      phase: this.stopRequested ? "stopping" : "recording",
      message: this.stopRequested ? "Finishing recognition. Only final output can be inserted." : "Recording. Interim text stays in this overlay.",
      interim: `${this.finalTranscript}${this.interim}`,
    });
  }

  private onError(event: SpeechErrorEventLike): void {
    if (this.closed) return;
    this.fail(errorMessage(event.error));
  }

  private onEnd(): void {
    if (this.closed) return;
    if (!this.stopRequested) {
      this.fail("Recording was interrupted. Nothing was inserted.");
      return;
    }
    const transcript = validSpeechTranscript(this.finalTranscript);
    if (!transcript) {
      this.fail("No valid final speech output was received. Nothing was inserted.");
      return;
    }
    if (!this.callbacks.isTargetCurrent(this.target)) {
      this.fail("The editor, file, or caret changed. Nothing was inserted.");
      return;
    }
    let inserted = false;
    try {
      inserted = this.callbacks.commit(this.target, transcript);
    } catch {
      inserted = false;
    }
    if (!inserted) {
      this.fail("The insertion point is no longer valid. Nothing was inserted.");
      return;
    }
    this.finish("inserted", "Final speech text inserted as one undoable edit.", false);
  }

  private fail(message: string): void {
    this.finish("failed", message, true);
  }

  private finish(phase: "inserted" | "failed" | "cancelled", message: string, abort: boolean): void {
    if (this.closed) return;
    this.closed = true;
    this.clearTimer();
    if (abort) {
      try { this.recognition.abort(); } catch { /* The provider may already have stopped. */ }
    }
    this.detachRecognition();
    this.callbacks.onUpdate({ phase, message, interim: "" });
    this.callbacks.onFinished();
  }

  private update(phase: SpeechRunUpdate["phase"], message: string): void {
    this.callbacks.onUpdate({ phase, message, interim: `${this.finalTranscript}${this.interim}` });
  }

  private armTimeout(delay: number, callback: () => void): void {
    this.clearTimer();
    this.timer = this.scheduler.setTimeout(callback, delay);
  }

  private clearTimer(): void {
    if (this.timer === undefined) return;
    this.scheduler.clearTimeout(this.timer);
    this.timer = undefined;
  }

  private detachRecognition(): void {
    this.recognition.onstart = null;
    this.recognition.onresult = null;
    this.recognition.onerror = null;
    this.recognition.onend = null;
  }
}
