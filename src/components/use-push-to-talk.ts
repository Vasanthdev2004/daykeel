/* Adapted from apps/web/src/speech/useDictationShortcut.ts @ c4905e1.
   MIT, see LICENSE.shell. */
import { useEffect, useRef, type RefObject } from "react";
import {
  heldDraft,
  holdThreshold,
  isSpace,
  startsHold,
  typesCharacter,
} from "@/lib/push-to-talk";
import type { VoiceIssue, VoiceState } from "./use-voice-input";

type Hold = {
  // Where Space went down: anywhere Space has no job, or the empty message box.
  source: "page" | "composer";
  before: string;
  timer?: number;
  // The threshold passed, so the key now records instead of typing.
  owned: boolean;
};

// Space types in, presses, toggles, selects or scrolls these, so it stays theirs.
const controls = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "summary",
  "iframe",
  "audio[controls]",
  "video[controls]",
  "[contenteditable]:not([contenteditable=false])",
  ...[
    "application",
    "button",
    "checkbox",
    "combobox",
    "grid",
    "gridcell",
    "link",
    "listbox",
    "menu",
    "menubar",
    "menuitem",
    "menuitemcheckbox",
    "menuitemradio",
    "option",
    "radio",
    "radiogroup",
    "scrollbar",
    "searchbox",
    "slider",
    "spinbutton",
    "switch",
    "tab",
    "tablist",
    "textbox",
    "tree",
    "treegrid",
    "treeitem",
  ].map((role) => `[role=${role}]`),
].join(",");

// An open dialog, menu, listbox or popover keeps the keyboard. Tooltips don't.
const layers =
  '[role=dialog],[role=alertdialog],[role=menu],[role=listbox],[data-slot$="-popup"]:not([data-slot="tooltip-popup"])';
export function layerOpen() {
  return Array.from(document.querySelectorAll(layers)).some(
    (layer) => !layer.hasAttribute("data-closed") && layer.checkVisibility(),
  );
}

function spaceFocus(target: EventTarget | null, field: HTMLElement | null) {
  if (field && target === field) return "composer";
  if (
    !(target instanceof Element) ||
    target === document.body ||
    target === document.documentElement
  )
    return "page";
  // Anything reachable with Tab may use Space, such as a scrolling region.
  const tabbable =
    (target instanceof HTMLElement || target instanceof SVGElement) &&
    target.tabIndex >= 0;
  return tabbable ||
    (target instanceof HTMLElement && target.isContentEditable) ||
    target.closest(controls)
    ? "control"
    : "page";
}

const active = (state: VoiceState) =>
  state.phase === "idle" || state.phase === "error";

/**
 * Hold Space to talk: past the threshold a held Space records, and letting go
 * transcribes. It works where Space has no other job and in an empty message
 * box, where a tap still types a space.
 */
export function usePushToTalk({
  enabled,
  unavailable,
  field,
  voice,
  restore,
}: {
  /** The setting is on and this device has voice input and a keyboard. */
  enabled: boolean;
  /** The selected provider can't transcribe, so a hold explains why instead. */
  unavailable: boolean;
  field: RefObject<HTMLTextAreaElement | null>;
  voice: {
    state: VoiceState;
    hold(): void;
    letGo(): void;
    explain(error: VoiceIssue): void;
  };
  /** Puts the draft back without the spaces the held key typed. */
  restore: (draft: string) => void;
}) {
  const held = useRef<Hold | null>(null);
  const latest = useRef({ enabled, unavailable, voice, restore });
  useEffect(() => {
    latest.current = { enabled, unavailable, voice, restore };
  });

  useEffect(() => {
    function drop() {
      const hold = held.current;
      held.current = null;
      window.clearTimeout(hold?.timer);
      return hold;
    }
    // A hold that stops qualifying lets the message box type as usual. On the
    // page it keeps the key, so a repeat never scrolls or presses what took focus.
    function abandon(hold: Hold) {
      window.clearTimeout(hold.timer);
      hold.timer = undefined;
      if (hold.source === "composer") held.current = null;
    }
    function own() {
      const hold = held.current;
      if (!hold) return;
      hold.timer = undefined;
      const { enabled, unavailable, voice, restore } = latest.current;
      const box = field.current;
      const draft =
        hold.source === "composer"
          ? heldDraft(hold.before, box?.value ?? "")
          : hold.before;
      if (
        !enabled ||
        draft === null ||
        !active(voice.state) ||
        document.hidden ||
        layerOpen() ||
        spaceFocus(document.activeElement, box) !== hold.source
      )
        return abandon(hold);
      hold.owned = true;
      if (hold.source === "composer") restore(draft);
      if (unavailable) voice.explain("unsupported");
      else voice.hold();
    }
    function down(e: KeyboardEvent) {
      const hold = held.current;
      if (hold) {
        if (isSpace(e)) e.preventDefault();
        // Another key first means typing, as when a fast typist rolls over Space.
        else if (!hold.owned) abandon(hold);
        // A stray letter while the message box records would go out ahead of
        // the transcript.
        else if (hold.source === "composer" && typesCharacter(e))
          e.preventDefault();
        return;
      }
      const { enabled, voice } = latest.current;
      if (!enabled || !startsHold(e) || e.defaultPrevented) return;
      const box = field.current;
      const source = spaceFocus(e.target, box);
      if (source === "control" || layerOpen()) return;
      const before = source === "composer" ? (box?.value ?? "") : "";
      const ready = active(voice.state);
      if (before.trim() || (!ready && source === "composer")) return;
      // A tap still types a space in the message box. Elsewhere Space would
      // scroll, so push-to-talk keeps it, even while voice is still busy
      // with the last clip. Then the key does nothing until it comes up.
      if (source === "page") e.preventDefault();
      held.current = {
        source,
        before,
        owned: false,
        timer: ready ? window.setTimeout(own, holdThreshold) : undefined,
      };
    }
    function up(e: KeyboardEvent) {
      if (!isSpace(e) || !held.current) return;
      e.preventDefault();
      if (drop()?.owned) latest.current.voice.letGo();
    }
    // Keyup never arrives once the window loses focus, so that ends the hold.
    function leave() {
      if (drop()?.owned) latest.current.voice.letGo();
    }
    function hidden() {
      if (document.hidden) leave();
    }
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", leave);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      drop();
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", leave);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [field]);
}
