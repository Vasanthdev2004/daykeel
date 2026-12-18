// Adapted from Thesys Inc. 1.3.1, revision ddaec48. MIT, see LICENSE.
import type { ASTNode, Statement } from "./ast";
import { walkAST } from "./ast";
import { parseExpression } from "./expressions";
import { tokenize } from "./lexer";
import { materializeValue, withStatementId } from "./materialize";
import { autoClose, split } from "./statements";
import {
  isElementNode,
  type ElementNode,
  type JSONSchemaDef,
  type LibraryJSONSchema,
  type MaterializeCtx,
  type ParamDef,
  type ParamMap,
  type ParseResult,
  type ValidationError,
} from "./types";
import { getSchemaDefaultValue, pushValidationIssue } from "./validation";

// ─────────────────────────────────────────────────────────────────────────────
// Result building
// ─────────────────────────────────────────────────────────────────────────────

function emptyResult(incomplete = true): ParseResult {
  return {
    root: null,
    meta: {
      incomplete,
      unresolved: [],
      orphaned: [],
      statementCount: 0,
      errors: [],
    },
  };
}

const DEFAULT_ROOT_STATEMENT_ID = "root";

function isComponentCall(
  node: ASTNode | undefined,
): node is Extract<ASTNode, { k: "Comp" }> {
  return node?.k === "Comp" && !node.fn;
}

/** Entry: `root`, else the first statement that calls the root component. */
function pickEntry(
  stmtMap: Map<string, Statement>,
  rootName?: string,
): { id: string; fallback: boolean } | null {
  if (stmtMap.has(DEFAULT_ROOT_STATEMENT_ID))
    return { id: DEFAULT_ROOT_STATEMENT_ID, fallback: false };
  for (const stmt of stmtMap.values()) {
    if (isComponentCall(stmt.expr) && stmt.expr.name === rootName)
      return { id: stmt.id, fallback: true };
  }
  return null;
}

/** Follow refs to the entry's value; a component call that did not render was dropped by validation. */
function resolvesToComponentCall(
  node: ASTNode | undefined,
  syms: Map<string, ASTNode>,
): boolean {
  const seen = new Set<string>();
  while (node?.k === "Ref" && !seen.has(node.n)) {
    seen.add(node.n);
    node = syms.get(node.n);
  }
  return isComponentCall(node);
}

/** Statement expressions whose component calls have their `componentId`. */
const stampedStatements = new WeakSet<ASTNode>();

function buildResult(
  stmtMap: Map<string, Statement>,
  wasIncomplete: boolean,
  stmtCount: number,
  cat: ParamMap | undefined,
  rootName?: string,
): ParseResult {
  const entry = pickEntry(stmtMap, rootName);

  const syms = new Map<string, ASTNode>();
  for (const [id, stmt] of stmtMap) {
    const expr = stmt.expr;
    syms.set(id, expr);
    // Component calls get ids, so a "where did this come from" view can name them: the
    // statement's own call its name (it may be rendered from an expression, without a
    // statementId), an inline one its position. A statement the streaming parser reuses
    // keeps its expression, already stamped.
    if (!stampedStatements.has(expr)) {
      stampedStatements.add(expr);
      let n = 0;
      walkAST(expr, (node) => {
        if (isComponentCall(node))
          node.componentId = node === expr ? id : `${id}.${n++}`;
      });
    }
  }
  const unres: string[] = [];
  const errors: ValidationError[] = [];
  // Track orphaned: start with value statement IDs, delete as they're reached.
  const unreached = new Set<string>();
  for (const id of stmtMap.keys()) {
    if (id === entry?.id) continue;
    unreached.add(id);
  }
  const ctx: MaterializeCtx = {
    syms,
    cat,
    errors,
    unres,
    visited: new Set(),
    partial: wasIncomplete,
    currentStatementId: entry?.id,
    unreached,
  };

  let root: ElementNode | null = null;
  if (entry) {
    const materialized = materializeValue(syms.get(entry.id)!, ctx);
    if (isElementNode(materialized)) {
      root = withStatementId(materialized, entry.id);
    }
  }

  // Streaming consumers drop parser errors until the stream ends, so this reads as a stream-end check.
  ctx.currentStatementId = entry?.id;
  const component = rootName ?? "";
  if (!entry) {
    pushValidationIssue(ctx, component, "", {
      code: "no-root",
      reason: "missing",
    });
  } else if (!root && !resolvesToComponentCall(syms.get(entry.id), syms)) {
    pushValidationIssue(ctx, component, "", {
      code: "no-root",
      reason: "not-component",
    });
  } else if (entry.fallback) {
    pushValidationIssue(ctx, component, "", {
      code: "no-root",
      reason: root ? "fallback" : "missing",
    });
  }

  // With no entry nothing is reachable; `no-root` alone describes the problem.
  const orphaned = entry ? [...unreached] : [];

  const result: ParseResult = {
    root,
    meta: {
      incomplete: wasIncomplete,
      unresolved: unres,
      orphaned,
      statementCount: stmtCount,
      errors: errors,
    },
  };
  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

/** Text that starts a layout language statement (`name =` or `$name =`). */
const STATEMENT_START = /^\s*\$?[A-Za-z_]\w*\s*=(?!=)/;
/** A line that starts with ```, then an optional tag and the rest of the line. */
const FENCE_LINE = /^[ \t]*```[ \t]*([\w.+-]*)[ \t]*(.*?)[ \t]*\r?$/;

/** Code on a fence opener's line (```layout root = ... or ```root = ...), or null. */
function openerCode(tag: string, rest: string): string | null {
  if (STATEMENT_START.test(rest)) return rest;
  if (tag && /^=(?!=)/.test(rest)) return tag + " " + rest;
  return null;
}

/** String and bracket state after a line of code: an open "..." string, and the bracket depth. */
function scanCode(line: string, state: { open: boolean; depth: number }): void {
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (state.open) {
      if (c === "\\") i++;
      else if (c === '"') state.open = false;
    } else if (c === '"') state.open = true;
    else if (c === "(" || c === "[" || c === "{") state.depth++;
    else if ((c === ")" || c === "]" || c === "}") && state.depth > 0)
      state.depth--;
  }
}

/** Whether a block's first code line (after blank and comment lines) starts a statement. */
function startsProgram(block: string): boolean {
  return STATEMENT_START.test(block.replace(/^(\s*(\/\/|#)[^\n]*\n)+/, ""));
}

/** Extract the program from markdown code fences, or return the input when no fence holds one. */
export function stripFences(input: string): string {
  if (!input.includes("```")) return input; // no fence anywhere: nothing to extract
  const blocks: string[] = [];
  const outside: string[] = [];
  let body: string[] | null = null;
  let script = false;
  const scan = { open: false, depth: 0 };
  for (const line of input.split("\n")) {
    const fence = scan.open ? null : FENCE_LINE.exec(line);
    if (!fence) {
      if (script) continue;
      (body ?? outside).push(line);
      // Code lines are scanned for strings: every line inside a fence, and outside one a
      // statement and its continuation lines, so a quote in prose like `5"` is harmless.
      if (
        scan.open ||
        scan.depth > 0 ||
        body !== null ||
        STATEMENT_START.test(line)
      ) {
        scanCode(line, scan);
      }
      continue;
    }
    scan.depth = 0; // a fence line ends any statement
    const [, tag = "", rest = ""] = fence;
    if (body !== null) {
      // Any fence line closes an open fence; what follows it on that line is ignored.
      if (!script) blocks.push(body.join("\n"));
      body = null;
      script = false;
      continue;
    }
    if (rest.includes("```")) continue; // a ``` pair on one line is inline code in prose
    const code = openerCode(tag, rest);
    script = /(?:^|-)js$/i.test(tag);
    body = code === null ? [] : [code];
  }
  if (body !== null && !script) blocks.push(body.join("\n")); // unterminated (streaming)
  if (blocks.some(startsProgram)) return blocks.join("\n");
  // No fence starts a program: use an unfenced program (a stray closing ```, or ```js helpers).
  const unfenced = outside.some((l) => STATEMENT_START.test(l));
  return unfenced || blocks.every((b) => b.trim() === "")
    ? outside.join("\n")
    : blocks.join("\n");
}

/** Strip // and # line comments outside of strings (handles both " and ' delimiters). */
function stripComments(input: string): string {
  let inStr: false | '"' | "'" = false;
  return input
    .split("\n")
    .map((line) => {
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (inStr) {
          if (c === "\\" && i + 1 < line.length) {
            i++; // skip escaped char
            continue;
          }
          if (c === inStr) inStr = false;
          continue;
        }
        if (c === '"' || c === "'") {
          inStr = c;
          continue;
        }
        // // style comments
        if (c === "/" && line[i + 1] === "/") {
          return line.substring(0, i).trimEnd();
        }
        // # style comments (Python/YAML style — LLMs sometimes use these)
        if (c === "#") {
          return line.substring(0, i).trimEnd();
        }
      }
      return line;
    })
    .join("\n");
}

/** Clean LLM response: strip fences, comments, whitespace. */
function preprocess(input: string): string {
  return stripComments(stripFences(input.trim())).trim();
}

export interface StreamParser {
  push(chunk: string): ParseResult;
  set(fullText: string): ParseResult;
  getResult(): ParseResult;
}

export function createStreamParser(
  cat: ParamMap,
  rootName?: string,
): StreamParser {
  let buf = ""; // raw accumulated input (kept for set() diffing)
  // Preprocessed view of `buf` (fences + comments stripped, same as parse()'s
  // preprocess). The completed-statement scan runs over THIS, never the raw
  // buffer — so leading markdown prose / ```fences``` (e.g. an apostrophe in
  // "You're …" before the program) can't corrupt statement-boundary detection.
  let cleaned = "";
  let completedEnd = 0; // watermark: how far into `cleaned` is already completed
  const completedStmtMap = new Map<string, Statement>();

  let completedCount = 0;

  function addStmt(text: string) {
    // `text` is sliced from `cleaned`, so it's already fence/comment-free.
    const t = text.trim();
    if (!t) return;
    for (const s of split(tokenize(t))) {
      const expr = parseExpression(s.tokens);
      const stmt = { id: s.id, expr };
      completedStmtMap.set(s.id, stmt);
      completedCount++;
    }
  }

  // Recompute `cleaned` from `buf`. If the already-completed prefix is no longer
  // a prefix of the new cleaned text (e.g. an opening ```fence``` just appeared
  // and shifted the stripped output), the watermark + cache are stale, so reset
  // and re-scan. When the prefix is stable (the common streaming case) the cache
  // is kept; pending text is overlaid on a copy when building the current result.
  function refreshCleaned() {
    const next = preprocess(buf);
    if (!next.startsWith(cleaned.slice(0, completedEnd))) {
      completedEnd = 0;
      completedStmtMap.clear();
      completedCount = 0;
    }
    cleaned = next;
  }

  function scanNewCompleted(): number {
    let depth = 0,
      ternaryDepth = 0,
      inStr: false | '"' | "'" = false,
      esc = false;
    let stmtStart = completedEnd;

    for (let i = completedEnd; i < cleaned.length; i++) {
      const c = cleaned[i];
      if (esc) {
        esc = false;
        continue;
      }
      if (c === "\\" && inStr) {
        esc = true;
        continue;
      }
      if (inStr) {
        if (c === inStr) inStr = false;
        continue;
      }
      if (c === '"' || c === "'") {
        inStr = c;
        continue;
      }

      if (c === "(" || c === "[" || c === "{") depth++;
      else if (c === ")" || c === "]" || c === "}")
        depth = Math.max(0, depth - 1);
      // Track ternary ? and : at bracket depth 0 (colons inside {} are object key separators)
      else if (c === "?" && depth === 0) ternaryDepth++;
      else if (c === ":" && depth === 0 && ternaryDepth > 0) ternaryDepth--;
      else if (c === "\n" && depth <= 0 && ternaryDepth <= 0) {
        // Before splitting, look ahead past whitespace to see if the next
        // meaningful character is `?` or `:` — ternary continuation.
        let peek = i + 1;
        while (
          peek < cleaned.length &&
          (cleaned[peek] === " " ||
            cleaned[peek] === "\t" ||
            cleaned[peek] === "\r" ||
            cleaned[peek] === "\n")
        )
          peek++;
        if (
          peek < cleaned.length &&
          (cleaned[peek] === "?" || (cleaned[peek] === ":" && ternaryDepth > 0))
        ) {
          continue; // ternary continuation — don't split
        }
        // Depth-0 newline = end of a statement
        const t = cleaned.slice(stmtStart, i).trim();
        if (t) addStmt(t);
        stmtStart = i + 1; // next statement begins after this newline
        completedEnd = i + 1; // advance the "already processed" watermark
      }
    }

    return stmtStart; // start of the current pending (incomplete) statement
  }

  function currentResult(): ParseResult {
    refreshCleaned();
    const pendingStart = scanNewCompleted();
    const pendingText = cleaned.slice(pendingStart).trim();

    // No pending text — all statements are complete
    if (!pendingText) {
      if (completedCount === 0) return emptyResult();
      return buildResult(
        completedStmtMap,
        false,
        completedCount,
        cat,
        rootName,
      );
    }

    // `cleaned` is already preprocessed (fences + comments stripped); just
    // autoclose the incomplete trailing statement so it's syntactically valid.
    const { text: closed, wasIncomplete } = autoClose(pendingText);
    const stmts = split(tokenize(closed));

    if (!stmts.length) {
      if (completedCount === 0) return emptyResult(wasIncomplete);
      return buildResult(
        completedStmtMap,
        wasIncomplete,
        completedCount,
        cat,
        rootName,
      );
    }

    // New IDs can render progressively; existing IDs are replaced only when
    // the pending expression no longer needs automatic closing.
    const allStmtMap = new Map(completedStmtMap);
    for (const s of stmts) {
      if (completedStmtMap.has(s.id) && wasIncomplete) continue;
      const expr = parseExpression(s.tokens);
      const stmt = { id: s.id, expr };
      allStmtMap.set(s.id, stmt);
    }

    return buildResult(
      allStmtMap,
      wasIncomplete,
      completedCount + stmts.length,
      cat,
      rootName,
    );
  }

  function reset() {
    buf = "";
    cleaned = "";
    completedEnd = 0;
    completedStmtMap.clear();
    completedCount = 0;
  }

  return {
    push(chunk) {
      buf += chunk;
      return currentResult();
    },
    set(fullText) {
      if (fullText.length < buf.length || !fullText.startsWith(buf)) {
        reset();
      }
      const delta = fullText.slice(buf.length);
      if (delta) buf += delta;
      return currentResult();
    },
    getResult: currentResult,
  };
}

type DataDefs = Map<string, unknown>;

// {$ref: "#/$defs/ActionExpression"} or {$ref: "#/$defs/Format", default: "x"}
// -> its body plus the keys beside the $ref, so action slots and named prop
// types validate as inline schemas. A named type that refers to itself (a
// tree) stays a $ref inside its own body, so inlining ends.
function inlineDataRefs(
  node: unknown,
  defs: DataDefs,
  inlining?: Set<string>,
): unknown {
  if (!node || typeof node !== "object") return node;
  const { $ref: ref, ...beside } = node as Record<string, unknown>;
  if (typeof ref === "string") {
    if (!defs.has(ref) || inlining?.has(ref)) return node;
    const body = inlineDataRefs(
      defs.get(ref),
      defs,
      new Set(inlining).add(ref),
    );
    return { ...(body as object), ...beside };
  }
  const copy = (Array.isArray(node) ? [...node] : { ...node }) as Record<
    string,
    unknown
  >;
  let changed = false;
  for (const [key, value] of Object.entries(copy)) {
    copy[key] = inlineDataRefs(value, defs, inlining);
    changed ||= copy[key] !== value;
  }
  return changed ? copy : node;
}

function compileParams(def: JSONSchemaDef, defs: DataDefs): ParamDef[] {
  const properties = def.properties ?? {};
  const required = def.required ?? [];
  return Object.keys(properties).map((key) => {
    const schema = defs.size
      ? inlineDataRefs(properties[key], defs)
      : properties[key];
    return {
      name: key,
      required: required.includes(key),
      defaultValue: getSchemaDefaultValue(schema),
      schema,
    };
  });
}

export function compileSchema(schema: LibraryJSONSchema): ParamMap {
  const map: ParamMap = new Map();
  const components =
    schema.properties && new Set(Object.keys(schema.properties));
  const defs: DataDefs = new Map();
  for (const [name, body] of Object.entries(schema.$defs ?? {})) {
    // zod names an untagged recursive type (a z.lazy prop) __schema0. Validation
    // does not follow it, as before.
    if (/^__schema\d+$/.test(name)) continue;
    const isData = components && !components.has(name);
    if (isData) defs.set(`#/$defs/${name}`, body);
  }
  for (const [name, def] of Object.entries(schema.$defs ?? {})) {
    // Skip non-component defs, e.g. zod's hoisted recursive schemas (__schema0).
    if (components ? !components.has(name) : defs.has(`#/$defs/${name}`))
      continue;
    map.set(name, { params: compileParams(def, defs) });
  }
  return map;
}

/**
 * Create a streaming parser from a library JSON Schema document.
 * Pass `library.toJSONSchema()` to get the schema.
 */
export function createStreamingParser(
  schema: LibraryJSONSchema,
  rootName?: string,
): StreamParser {
  return createStreamParser(compileSchema(schema), rootName);
}
