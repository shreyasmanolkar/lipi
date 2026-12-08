import { classifyMarkdownContext } from "../editor/context.ts";
import type { SessionState } from "../editor/session-field.ts";
import type { EditorState } from "@codemirror/state";
import type { NativeLanguage } from "../settings.ts";

export const LANGUAGE_LABELS: Record<NativeLanguage, string> = {
  hi: "हिन्दी",
  mr: "मराठी",
  ta: "தமிழ்",
  bn: "বাংলা",
};

export const LANGUAGE_NAMES: Record<NativeLanguage, string> = {
  hi: "Hindi",
  mr: "Marathi",
  ta: "Tamil",
  bn: "Bengali",
};

const ZONE_LABELS: Record<string, string> = {
  metadata: "frontmatter",
  code: "code",
  math: "math",
  links: "links and destinations",
  identifiers: "tags and identifiers",
  templates: "templates or comments",
  structure: "Markdown structure",
  selection: "multiple cursors or a selection",
  composition: "native keyboard composition",
  "uncertain-markdown": "unclear Markdown context",
  "read-only": "a read-only editor",
};

export interface EditorIndicator {
  enabled: boolean;
  language: NativeLanguage;
  label: string;
  pauseText: string | null;
  title: string;
}

function pauseTextFor(state: EditorState, session: SessionState): string | null {
  if (!session.mode.enabled) return null;
  if (state.readOnly) return ZONE_LABELS["read-only"];
  if (session.phase === "Paused") return ZONE_LABELS[session.reason] ?? session.reason.replaceAll("-", " ");
  if (session.phase === "Collecting" || session.phase === "Literal" || session.phase === "ProvisionalPeriod") return null;

  const head = state.selection.main.head;
  const decision = classifyMarkdownContext(state, { from: head, to: head });
  if (decision.kind === "protected") return ZONE_LABELS[decision.zone] ?? decision.zone;
  if (decision.kind === "pause") return ZONE_LABELS[decision.reason] ?? "unclear Markdown context";
  return null;
}

export function editorIndicator(state: EditorState, session: SessionState, packStatus?: string): EditorIndicator {
  const enabled = session.mode.enabled;
  const language = session.mode.language;
  const localDataOnly = enabled && packStatus === "user-data";
  const resourcePause = enabled && packStatus === "preparing" ? "preparing language"
    : enabled && packStatus === "failed" ? "language pack failed; retry in settings"
      : enabled && packStatus === "unavailable" ? "language pack unavailable"
        : null;
  const pauseText = resourcePause ?? pauseTextFor(state, session);
  const label = enabled ? LANGUAGE_LABELS[language] : "EN";
  const status = resourcePause === "preparing language" ? `${label} · preparing`
    : resourcePause ? `${label} · unavailable`
      : pauseText ? `${label} · paused in ${pauseText}`
        : localDataOnly ? `${label} · local only` : label;
  const englishName = enabled ? LANGUAGE_NAMES[language] : "English";
  const title = pauseText
    ? resourcePause === "preparing language"
      ? `${englishName} — preparing language. Typing stays in Latin until it is ready.`
      : resourcePause
        ? `${englishName} — ${resourcePause}. Typing stays in Latin; retry from plugin settings when available.`
        : `${englishName} — paused in ${pauseText}. The note text is left unchanged here.`
    : enabled && localDataOnly
      ? `${englishName} enabled for this editor. Only configured local overrides and rules are available while its bundled pack is unavailable.`
      : enabled
        ? `${englishName} enabled for this editor. Click to switch to English.`
      : `English (EN). Click to enable ${LANGUAGE_NAMES[language]}.`;
  return { enabled, language, label: status, pauseText, title };
}
