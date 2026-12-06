import { Transaction } from "@codemirror/state";
import { ViewPlugin, type EditorView, type ViewUpdate } from "@codemirror/view";
import { isolateHistory } from "@codemirror/commands";
import {
  clearL02CandidateSession,
  createL02BoundaryExtension,
  dismissL02CandidateSession,
} from "./l02-boundary";
import { createL03CompositionExtension } from "./l03-composition";
import { createL04VimExtension, setL04ForceUnknownModeForProbe } from "./l04-vim";
import { PINNED_HOST_API_VERSION } from "./l04-vim-contract";
import {
  apiVersion,
  editorInfoField,
  editorLivePreviewField,
  MarkdownView,
  Notice,
  Plugin,
  type Editor,
  type MarkdownFileInfo,
} from "obsidian";

declare const __PROBE_BUILD_METADATA__: string;
declare const __PROBE_HOST_MODULES__: string;

interface ProbeBuildMetadata {
  candidateMinAppVersion: string;
  pluginVersion: string;
  packageManager: string;
  declaredVersions: Record<string, string>;
}

interface ProbeEvent {
  seq: number;
  at: string;
  event: string;
  [key: string]: unknown;
}

const BUILD_METADATA = JSON.parse(__PROBE_BUILD_METADATA__) as ProbeBuildMetadata;
const HOST_MODULES = JSON.parse(__PROBE_HOST_MODULES__) as string[];
const MAX_EVENTS = 2000;
const MAX_RANGES = 20;

class HostProbeRecorder {
  private sequence = 0;
  private nextViewId = 0;
  private nextEditorId = 0;
  private readonly events: ProbeEvent[] = [];
  private readonly views = new Map<number, EditorView>();
  private readonly livePreviewByView = new Map<number, boolean | null>();
  private readonly editorIds = new WeakMap<Editor, number>();
  private droppedEvents = 0;

  constructor(private readonly app: Plugin["app"]) {}

  record(event: string, detail: Record<string, unknown> = {}): void {
    const entry: ProbeEvent = {
      seq: ++this.sequence,
      at: new Date().toISOString(),
      monotonicMs: Math.round(performance.now() * 1000) / 1000,
      event,
      ...detail,
    };

    if (this.events.length < MAX_EVENTS) this.events.push(entry);
    else this.droppedEvents += 1;

    console.info(`[lipi-host-probe] ${JSON.stringify(entry)}`);
  }

  environment(): Record<string, unknown> {
    return {
      hostApiVersion: apiVersion,
      candidateMinAppVersion: BUILD_METADATA.candidateMinAppVersion,
      probePluginVersion: BUILD_METADATA.pluginVersion,
      packageManager: BUILD_METADATA.packageManager,
      declaredVersions: BUILD_METADATA.declaredVersions,
      loadedHostModules: HOST_MODULES,
      vimModeAdapter: {
        hostApiVersionPin: PINNED_HOST_API_VERSION,
        modeSignal: "candidate view.cm.state.vim plus legacy vim-mode-change event",
        provenance: "upstream CodeMirror Vim source; exact Obsidian-bundled revision unverified",
        hostValidation: "passed on Arch Linux x86_64 with API 1.13.7",
        unknownMode: "suspend candidate conversion and pass editor input through",
      },
      privacy: "No document text, file paths, or selections' text are captured.",
    };
  }

  trackedViewCount(): number {
    return this.views.size;
  }

  registerView(view: EditorView): number {
    const id = ++this.nextViewId;
    this.views.set(id, view);
    const snapshot = this.describeView(id, view);
    this.livePreviewByView.set(id, snapshot.livePreview as boolean | null);
    this.record("cm6.view.create", snapshot);
    return id;
  }

  unregisterView(id: number): void {
    const view = this.views.get(id);
    this.record("cm6.view.destroy", view ? this.describeView(id, view) : { viewId: id });
    this.views.delete(id);
    this.livePreviewByView.delete(id);
  }

  viewUpdated(id: number, update: ViewUpdate): void {
    const snapshot = this.describeView(id, update.view);
    if (this.livePreviewByView.get(id) !== snapshot.livePreview) {
      this.livePreviewByView.set(id, snapshot.livePreview as boolean | null);
      this.record("cm6.view.mode", snapshot);
    }

    this.record("cm6.view.update", {
      ...snapshot,
      docChanged: update.docChanged,
      selectionSet: update.selectionSet,
      focusChanged: update.focusChanged,
      viewportChanged: update.viewportChanged,
      transactionCount: update.transactions.length,
    });

    for (const transaction of update.transactions) {
      this.recordTransaction(id, update.view, transaction);
    }
  }

  workspaceEvent(event: string): void {
    this.record(`workspace.${event}`, {
      activeMarkdownEditorId: this.activeEditorId(),
      trackedViews: [...this.views.entries()].map(([id, view]) => this.describeView(id, view)),
    });
  }

  editorChanged(editor: Editor, info: MarkdownView | MarkdownFileInfo): void {
    const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
    const infoEditor = info.editor;
    this.record("obsidian.editor-change", {
      editorId: this.editorId(editor),
      infoType: info instanceof MarkdownView ? "MarkdownView" : "MarkdownFileInfo",
      infoEditorId: infoEditor ? this.editorId(infoEditor) : null,
      isActiveMarkdownEditor: activeView?.editor === editor,
      matchingCmViewIds: [...this.views.entries()]
        .filter(([, view]) => view.state.field(editorInfoField, false)?.editor === editor)
        .map(([id]) => id),
    });
  }

  ownershipSnapshot(): void {
    this.record("probe.ownership-snapshot", {
      activeMarkdownEditorId: this.activeEditorId(),
      trackedViews: [...this.views.entries()].map(([id, view]) => this.describeView(id, view)),
    });
  }

  report(): Record<string, unknown> {
    return {
      formatVersion: 2,
      generatedAt: new Date().toISOString(),
      environment: this.environment(),
      droppedEvents: this.droppedEvents,
      events: this.events,
    };
  }

  private recordTransaction(id: number, view: EditorView, transaction: Transaction): void {
    const userEvent = transaction.annotation(Transaction.userEvent) ?? null;
    let rangeCount = 0;
    const ranges: Record<string, unknown>[] = [];

    transaction.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
      rangeCount += 1;
      if (ranges.length < MAX_RANGES) {
        ranges.push({
          old: this.rangeGeometry(transaction.startState.doc, fromA, toA),
          new: this.rangeGeometry(transaction.newDoc, fromB, toB),
          removedUtf16Length: toA - fromA,
          insertedUtf16Length: inserted.length,
        });
      }
    });

    this.record("cm6.transaction", {
      viewId: id,
      ...this.describeView(id, view),
      docChanged: transaction.docChanged,
      docChangeCategory: transaction.docChanged ? this.category(userEvent) : null,
      userEvent,
      addToHistory: transaction.annotation(Transaction.addToHistory) ?? null,
      beforeDocumentUtf16Length: transaction.startState.doc.length,
      afterDocumentUtf16Length: transaction.newDoc.length,
      selectionBefore: this.selectionGeometry(transaction.startState.selection),
      selectionAfter: this.selectionGeometry(transaction.newSelection),
      effectCount: transaction.effects.length,
      isolateHistory: transaction.annotation(isolateHistory) ?? null,
      changeRangeCount: rangeCount,
      ranges,
      omittedRangeCount: Math.max(0, rangeCount - ranges.length),
    });
  }

  private describeView(id: number, view: EditorView): Record<string, unknown> {
    const info = view.state.field(editorInfoField, false);
    const editor = info?.editor;
    const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
    const livePreview = view.state.field(editorLivePreviewField, false);

    return {
      viewId: id,
      editorId: editor ? this.editorId(editor) : null,
      hasEditorInfo: info !== undefined,
      hasObsidianEditor: editor !== undefined,
      livePreview: livePreview ?? null,
      isComposing: view.composing,
      activeMarkdownEditorId: activeView ? this.editorId(activeView.editor) : null,
      isActiveMarkdownEditor: editor !== undefined && activeView?.editor === editor,
    };
  }

  private activeEditorId(): number | null {
    const activeView = this.app.workspace.getActiveViewOfType(MarkdownView);
    return activeView ? this.editorId(activeView.editor) : null;
  }

  private editorId(editor: Editor): number {
    const existing = this.editorIds.get(editor);
    if (existing !== undefined) return existing;
    const id = ++this.nextEditorId;
    this.editorIds.set(editor, id);
    return id;
  }

  private rangeGeometry(doc: Transaction["startState"]["doc"], from: number, to: number) {
    const start = doc.lineAt(from);
    const end = doc.lineAt(to);
    return {
      fromUtf16: from,
      toUtf16: to,
      start: { line: start.number, column: from - start.from },
      end: { line: end.number, column: to - end.from },
    };
  }

  private selectionGeometry(selection: Transaction["newSelection"]) {
    return selection.ranges.slice(0, MAX_RANGES).map((range) => ({
      anchorUtf16: range.anchor,
      headUtf16: range.head,
      fromUtf16: range.from,
      toUtf16: range.to,
    }));
  }

  private category(userEvent: string | null): string {
    if (!userEvent) return "unclassified";
    if (userEvent.startsWith("input.type.compose")) return "composition";
    if (userEvent.startsWith("input.type")) return "typing";
    if (userEvent.startsWith("input.paste")) return "paste";
    if (userEvent.startsWith("input.drop")) return "drop";
    if (userEvent.startsWith("delete")) return "delete";
    if (userEvent === "undo") return "undo";
    if (userEvent === "redo") return "redo";
    if (userEvent.startsWith("input.complete")) return "completion";
    return "other";
  }
}

function createProbeExtension(recorder: HostProbeRecorder) {
  return ViewPlugin.fromClass(class {
    private readonly id: number;

    constructor(view: EditorView) {
      this.id = recorder.registerView(view);
    }

    update(update: ViewUpdate): void {
      recorder.viewUpdated(this.id, update);
    }

    destroy(): void {
      recorder.unregisterView(this.id);
    }
  });
}

export default class LipiHostProbePlugin extends Plugin {
  private recorder!: HostProbeRecorder;

  onload(): void {
    this.recorder = new HostProbeRecorder(this.app);
    this.recorder.record("plugin.onload", this.recorder.environment());

    this.registerEvent(this.app.workspace.on("active-leaf-change", () => {
      this.recorder.workspaceEvent("active-leaf-change");
    }));
    this.registerEvent(this.app.workspace.on("file-open", (file) => {
      this.recorder.record("workspace.file-open", { hasFile: file !== null });
    }));
    this.registerEvent(this.app.workspace.on("layout-change", () => {
      this.recorder.workspaceEvent("layout-change");
    }));
    this.registerEvent(this.app.workspace.on("window-open", () => {
      this.recorder.workspaceEvent("window-open");
    }));
    this.registerEvent(this.app.workspace.on("window-close", () => {
      this.recorder.workspaceEvent("window-close");
    }));
    this.registerEvent(this.app.workspace.on("editor-change", (editor, info) => {
      this.recorder.editorChanged(editor, info);
    }));

    this.registerEditorExtension([
      createProbeExtension(this.recorder),
      createL04VimExtension(
        (event, detail) => this.recorder.record(event, detail),
        apiVersion,
        clearL02CandidateSession,
        dismissL02CandidateSession,
      ),
      ...createL02BoundaryExtension((event, detail) => this.recorder.record(event, detail)),
      createL03CompositionExtension((event, detail) => this.recorder.record(event, detail)),
    ]);

    this.addCommand({
      id: "record-ownership-snapshot",
      name: "Record active Markdown editor ownership snapshot",
      callback: () => this.recorder.ownershipSnapshot(),
    });
    this.addCommand({
      id: "copy-probe-report",
      name: "Copy sanitized host probe report",
      callback: () => { void this.copyReport(); },
    });
    this.addCommand({
      id: "l04-force-unknown-vim-mode",
      name: "L04 test: force unknown Vim adapter mode",
      callback: () => {
        setL04ForceUnknownModeForProbe(true);
        this.recorder.record("l04.unknown-mode-override", { enabled: true });
        new Notice("L04 test gate: Vim conversion suspended until the override is cleared.");
      },
    });
    this.addCommand({
      id: "l04-clear-unknown-vim-mode",
      name: "L04 test: clear unknown Vim adapter mode",
      callback: () => {
        setL04ForceUnknownModeForProbe(false);
        this.recorder.record("l04.unknown-mode-override", { enabled: false });
        new Notice("L04 test gate: Vim adapter mode detection restored.");
      },
    });
  }

  onunload(): void {
    this.recorder?.record("plugin.onunload", {
      trackedViewCountAtUnload: this.recorder?.trackedViewCount() ?? null,
    });
  }

  private async copyReport(): Promise<void> {
    this.recorder.record("probe.report-copy-requested");
    const report = JSON.stringify(this.recorder.report(), null, 2);

    try {
      await navigator.clipboard.writeText(report);
      new Notice("Lipi host probe report copied. It contains no note text or paths.");
    } catch {
      console.info("[lipi-host-probe-report]", report);
      new Notice("Clipboard unavailable; sanitized report written to the developer console.");
    }
  }
}
