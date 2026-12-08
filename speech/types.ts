export type SpeechAvailability = "available" | "downloadable" | "downloading" | "unavailable" | "unknown";
export type SpeechPermission = "granted" | "prompt" | "denied" | "unknown";

export interface SpeechAlternativeLike {
  readonly transcript: string;
}

export interface SpeechResultLike extends ArrayLike<SpeechAlternativeLike> {
  readonly isFinal: boolean;
}

export interface SpeechResultEventLike extends Event {
  readonly results: ArrayLike<SpeechResultLike>;
}

export interface SpeechErrorEventLike extends Event {
  readonly error: string;
}

export interface SpeechRecognitionPort {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  quality?: "command" | "dictation";
  onstart: ((event: Event) => void) | null;
  onresult: ((event: SpeechResultEventLike) => void) | null;
  onerror: ((event: SpeechErrorEventLike) => void) | null;
  onend: ((event: Event) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export interface SpeechRecognitionConstructor {
  new(): SpeechRecognitionPort;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<SpeechAvailability | string>;
}

export interface SpeechPermissionStatusLike extends EventTarget {
  readonly state: SpeechPermission;
}

export interface SpeechPermissionsLike {
  query(descriptor: { name: PermissionName }): Promise<SpeechPermissionStatusLike>;
}

export interface SpeechNavigatorLike {
  readonly onLine?: boolean;
  readonly mediaDevices?: { readonly getUserMedia?: (...constraints: unknown[]) => Promise<unknown> };
  readonly permissions?: SpeechPermissionsLike;
}

export interface SpeechRuntimeScope {
  readonly isSecureContext?: boolean;
  readonly SpeechRecognition?: SpeechRecognitionConstructor;
  readonly webkitSpeechRecognition?: SpeechRecognitionConstructor;
  readonly navigator?: SpeechNavigatorLike;
}

export interface SpeechCapability {
  readonly locale: string;
  readonly secureContext: boolean;
  readonly recognitionApi: boolean;
  readonly microphoneApi: boolean;
  readonly localOnlyApi: boolean;
  readonly availability: SpeechAvailability;
  readonly permission: SpeechPermission;
  readonly permissionStatus?: SpeechPermissionStatusLike;
  readonly network: "online" | "offline" | "unknown";
  readonly canRecord: boolean;
}

