import { ViewPlugin } from "@codemirror/view";

export const phoneticTypingView = ViewPlugin.fromClass(
  class PhoneticTypingView {
    // Each editor starts in English. Input hooks belong in the feasibility spike.
    readonly language = "en";
  },
);
