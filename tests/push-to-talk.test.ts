import { expect, test } from "vitest";
import {
  heldDraft,
  holdOutcome,
  holdThreshold,
  isSpace,
  shortestHold,
  startsHold,
  typesCharacter,
} from "../src/lib/push-to-talk";

const space = {
  key: " ",
  code: "Space",
  repeat: false,
  isComposing: false,
  keyCode: 32,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
};

test("only a fresh, unmodified Space outside a composition begins a hold", () => {
  expect(startsHold(space)).toBe(true);
  // Layouts that report only the key or only the physical code still count.
  expect(startsHold({ ...space, code: "" })).toBe(true);
  expect(startsHold({ ...space, key: "Unidentified" })).toBe(true);
  expect(startsHold({ ...space, repeat: true })).toBe(false);
  expect(startsHold({ ...space, isComposing: true })).toBe(false);
  expect(startsHold({ ...space, keyCode: 229 })).toBe(false);
  for (const modifier of ["altKey", "ctrlKey", "metaKey", "shiftKey"])
    expect(startsHold({ ...space, [modifier]: true })).toBe(false);
  expect(startsHold({ ...space, key: "Enter", code: "Enter" })).toBe(false);
  expect(isSpace({ key: "a", code: "KeyA" })).toBe(false);
});

test("a release shorter than the shortest hold discards the clip", () => {
  expect(holdThreshold).toBeGreaterThanOrEqual(200);
  expect(holdThreshold).toBeLessThanOrEqual(300);
  expect(holdOutcome(0)).toBe("discard");
  expect(holdOutcome(shortestHold - 1)).toBe("discard");
  expect(holdOutcome(shortestHold)).toBe("transcribe");
  expect(holdOutcome(4000)).toBe("transcribe");
});

test("push-to-talk removes only the spaces the held key typed", () => {
  expect(heldDraft("", " ")).toBe("");
  expect(heldDraft("", "   ")).toBe("");
  expect(heldDraft(" ", "  ")).toBe(" ");
  // A held key that typed nothing leaves the draft as it was.
  expect(heldDraft("", "")).toBe("");
  // Anything else typed during the hold means the user is writing.
  expect(heldDraft("", " a")).toBeNull();
  expect(heldDraft("", "a ")).toBeNull();
  expect(heldDraft("Draft", "Draft ")).toBeNull();
});

test("only character keys count as typing while the message box records", () => {
  const key = (key: string, mods: Record<string, boolean> = {}) => ({
    key,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...mods,
  });
  expect(typesCharacter(key("a"))).toBe(true);
  expect(typesCharacter(key("A"))).toBe(true);
  expect(typesCharacter(key("1"))).toBe(true);
  // AltGr on Windows reports Ctrl and Alt together.
  expect(typesCharacter(key("@", { ctrlKey: true, altKey: true }))).toBe(true);
  // Shortcuts and editing keys keep working.
  expect(typesCharacter(key("k", { ctrlKey: true }))).toBe(false);
  expect(typesCharacter(key("a", { metaKey: true }))).toBe(false);
  for (const name of ["Enter", "Escape", "Backspace", "ArrowLeft", "Tab"])
    expect(typesCharacter(key(name))).toBe(false);
});
