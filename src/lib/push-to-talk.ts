/* Hold Space to talk. The hold threshold, ignoring key repeats and IME
   composition, and treating window blur as a release are adapted from
   apps/web/src/speech/useDictationShortcut.ts @ c4905e1. MIT, see LICENSE.shell. */

/** Space must stay down this long to record. A quicker tap stays a tap. */
export const holdThreshold = 250;
/** Released sooner than this after recording starts, a clip has too little speech to send. */
export const shortestHold = 500;

type Press = Pick<
  KeyboardEvent,
  | "key"
  | "code"
  | "repeat"
  | "isComposing"
  | "keyCode"
  | "altKey"
  | "ctrlKey"
  | "metaKey"
  | "shiftKey"
>;

export function isSpace(press: Pick<KeyboardEvent, "key" | "code">) {
  return press.code === "Space" || press.key === " ";
}

/** Only a fresh, unmodified Space outside an IME composition can begin a hold. */
export function startsHold(press: Press) {
  return (
    isSpace(press) &&
    !press.repeat &&
    !press.isComposing &&
    // Some IMEs report a composing key only as keyCode 229.
    press.keyCode !== 229 &&
    !press.altKey &&
    !press.ctrlKey &&
    !press.metaKey &&
    !press.shiftKey
  );
}

/** A key that types a character rather than running a shortcut. AltGr reports Ctrl with Alt. */
export function typesCharacter(
  press: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey">,
) {
  return (
    press.key.length === 1 && !press.metaKey && (!press.ctrlKey || press.altKey)
  );
}

/** What a release does with a recording that has run for `recorded` ms. */
export function holdOutcome(recorded: number) {
  return recorded < shortestHold ? "discard" : "transcribe";
}

/**
 * The draft to restore once a hold in the message box becomes push-to-talk:
 * the text from before Space went down, without the spaces the held key typed.
 * Null when anything other than spaces arrived in the meantime.
 */
export function heldDraft(before: string, now: string) {
  return before.trim() || now.trim() ? null : before;
}
