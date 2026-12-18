import { autoClose } from "../../vendor/layout/core";
import { blocks, inspectLayout, program, validate } from "./layout-language";

const assignments = Object.entries(blocks).map(
  ([key, call]) => key + "=" + call,
);
const deletions = Object.keys(blocks).map((key) => key + "=null");

/**
 * Use the cumulative response for a transient preview. Only validate() can
 * authorize a commit. Always merge against the saved program, since
 * mergeStatements drops definitions unreachable from the current root.
 */
export function previewLayout(
  partial: string,
  previous?: string,
): string | null {
  if (!partial || partial.length > 1800) return null;
  let code = partial.trimStart();
  const fence = /^```(?:[a-z][a-z0-9_-]{0,31})?[ \t]*\r?\n/i;
  if (fence.test(code)) {
    code = code.replace(fence, "").replace(/\r?\n`{1,3}\s*$/, "");
  }

  // The statement parser can synthesize closing quotes and parentheses.
  // Detect the unfinished tail but never use synthesized text as an ID.
  const start = code.lastIndexOf("\n") + 1;
  const tail = code.slice(start).replace(/[ \t]/g, "").trimEnd();
  if (
    tail &&
    (autoClose(tail).wasIncomplete ||
      (!tail.includes("(") && !tail.endsWith("=null")))
  ) {
    if (
      !assignments.some((line) => line.startsWith(tail)) &&
      !(previous && deletions.some((line) => line.startsWith(tail)))
    )
      return null;
    code = code.slice(0, start);
  }

  if (!/^\s*root\s*=/m.test(code) || (previous && !validate(previous)))
    return null;
  const layout = inspectLayout(code, previous);
  if (!layout?.resolved.includes("verdict")) return null;
  const present = layout.resolved;
  // A client request must never appear before its corresponding split editor.
  return program(
    present.includes("split")
      ? present
      : present.filter((key) => key !== "draft"),
  );
}
