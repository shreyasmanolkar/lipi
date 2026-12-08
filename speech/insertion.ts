import type { EditorState, Text } from "@codemirror/state";
import type { EditorView as CMEditorView } from "@codemirror/view";
import type { NativeLanguage } from "../settings.ts";
import { classifyMarkdownContext } from "../editor/context.ts";
import { isolateHistory } from "../editor/cm-commands.ts";
import { pluginOrigin } from "../editor/commit-builder.ts";
import { Transaction } from "../editor/cm-state.ts";

export interface SpeechInsertionTarget {
  readonly view: CMEditorView;
  readonly doc: Text;
  readonly editor: object;
  readonly file: object | null;
  readonly from: number;
  readonly to: number;
  readonly language: NativeLanguage;
  readonly modeEnabled: boolean;
  readonly modeLanguage: NativeLanguage;
}

export function buildSpeechInsertionTransaction(target: SpeechInsertionTarget, transcript: string) {
  const state: EditorState = target.view.state;
  if (state.readOnly || !transcript || state.doc !== target.doc || state.selection.ranges.length !== 1 ||
      !state.selection.main.empty || state.selection.main.anchor !== target.from ||
      state.selection.main.head !== target.to || target.from !== target.to) return null;
  if (classifyMarkdownContext(state, { from: target.from, to: target.to }).kind !== "prose") return null;
  return state.update({
    changes: { from: target.from, to: target.to, insert: transcript },
    selection: { anchor: target.from + transcript.length },
    annotations: [
      Transaction.userEvent.of("input.complete"),
      Transaction.addToHistory.of(true),
      isolateHistory.of("full"),
      pluginOrigin.of("speech"),
    ],
    scrollIntoView: true,
  });
}
