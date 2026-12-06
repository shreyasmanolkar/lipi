import { Plugin } from "obsidian";
import { phoneticTypingView } from "./editor/phonetic-typing-view";

export default class PhoneticTypingPlugin extends Plugin {
  onload(): void {
    this.registerEditorExtension(phoneticTypingView);
  }
}
