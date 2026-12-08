import type { NativeLanguage } from "../settings.ts";
import type {
  SpeechAvailability,
  SpeechCapability,
  SpeechPermission,
  SpeechRecognitionConstructor,
  SpeechRecognitionPort,
  SpeechRuntimeScope,
} from "./types.ts";

export const SPEECH_LOCALES: Record<NativeLanguage, string> = {
  hi: "hi-IN",
  mr: "mr-IN",
  ta: "ta-IN",
  bn: "bn-IN",
};

function constructorOf(scope: SpeechRuntimeScope): SpeechRecognitionConstructor | undefined {
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

function permissionValue(value: unknown): SpeechPermission {
  return value === "granted" || value === "prompt" || value === "denied" ? value : "unknown";
}

async function microphonePermission(scope: SpeechRuntimeScope) {
  try {
    if (!scope.navigator?.permissions?.query) return { permission: "unknown" as const };
    const permissionStatus = await scope.navigator.permissions.query({ name: "microphone" as PermissionName });
    return { permission: permissionValue(permissionStatus.state), permissionStatus };
  } catch {
    return { permission: "unknown" as const };
  }
}

export async function inspectSpeechCapability(scope: SpeechRuntimeScope, language: NativeLanguage): Promise<SpeechCapability> {
  const Recognition = constructorOf(scope);
  const locale = SPEECH_LOCALES[language];
  const network = scope.navigator?.onLine === true ? "online" : scope.navigator?.onLine === false ? "offline" : "unknown";
  const secureContext = scope.isSecureContext === true;
  const microphoneApi = typeof scope.navigator?.mediaDevices?.getUserMedia === "function";
  const microphone = await microphonePermission(scope);
  if (!Recognition) {
    return {
      locale, secureContext, recognitionApi: false, microphoneApi, localOnlyApi: false, availability: "unknown",
      permission: microphone.permission, ...("permissionStatus" in microphone ? { permissionStatus: microphone.permissionStatus } : {}),
      network, canRecord: false,
    };
  }

  let localOnlyApi = false;
  try {
    localOnlyApi = "processLocally" in new Recognition();
  } catch {
    localOnlyApi = false;
  }

  let availability: SpeechAvailability = "unknown";
  if (localOnlyApi && typeof Recognition.available === "function") {
    try {
      const answer = await Recognition.available({ langs: [locale], processLocally: true });
      if (answer === "available" || answer === "downloadable" || answer === "downloading" || answer === "unavailable") {
        availability = answer;
      }
    } catch {
      availability = "unknown";
    }
  }

  return {
    locale,
    secureContext,
    recognitionApi: true,
    microphoneApi,
    localOnlyApi,
    availability,
    permission: microphone.permission,
    ...("permissionStatus" in microphone ? { permissionStatus: microphone.permissionStatus } : {}),
    network,
    canRecord: secureContext && microphoneApi && localOnlyApi && availability === "available" && microphone.permission !== "denied",
  };
}

export function createLocalRecognition(scope: SpeechRuntimeScope, capability: SpeechCapability): SpeechRecognitionPort | null {
  if (!capability.canRecord || !capability.secureContext || !capability.microphoneApi || !capability.localOnlyApi ||
      capability.availability !== "available") return null;
  const Recognition = constructorOf(scope);
  if (!Recognition) return null;
  try {
    const recognition = new Recognition();
    if (!("processLocally" in recognition)) return null;
    recognition.processLocally = true;
    if (recognition.processLocally !== true) return null;
    recognition.lang = capability.locale;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    if ("quality" in recognition) recognition.quality = "dictation";
    return recognition;
  } catch {
    return null;
  }
}

export function speechCapabilitySummary(capability: SpeechCapability): string {
  const route = !capability.secureContext
    ? "Microphone capture requires a secure host context."
    : !capability.recognitionApi
      ? "Speech recognition is unsupported in this runtime."
      : !capability.microphoneApi
        ? "Microphone capture is unsupported in this runtime."
        : !capability.localOnlyApi
          ? "This runtime cannot require on-device recognition."
          : capability.availability === "available"
            ? "On-device recognition is available for this locale."
            : capability.availability === "downloadable" || capability.availability === "downloading"
              ? "The on-device language resource is not ready. Lipi will not download it."
              : capability.availability === "unavailable"
                ? "On-device recognition is unavailable for this locale."
                : "On-device support for this locale could not be verified.";
  const permission = capability.permission === "denied"
    ? "Microphone permission is denied. Change it in the host or operating-system settings."
    : capability.permission === "granted"
      ? "Microphone permission is granted."
      : capability.permission === "prompt"
        ? "The host will ask for microphone permission after you consent and select Record."
        : "Microphone permission cannot be queried here; Record still requires explicit consent and host permission.";
  return `${route} ${permission}`;
}

export function availabilityLabel(value: SpeechAvailability): string {
  return value === "available" ? "available" : value === "downloadable" ? "download needed" :
    value === "downloading" ? "downloading" : value === "unavailable" ? "unavailable" : "unknown";
}
