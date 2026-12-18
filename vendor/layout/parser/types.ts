// Adapted from Thesys Inc. 1.3.1, revision ddaec48. MIT, see LICENSE.
import type { ASTNode } from "./ast";

export type JSONSchemaProperty = Record<string, unknown>;
/** A JSON Schema object; keywords are added as libraries use them (anyOf: the ActionExpression union). */
export type JSONSchemaDef = {
  properties?: JSONSchemaProperty;
  required?: string[];
  description?: string;
  /** A string, or an array for a union of basic types: `["number", "string"]`. */
  type?: string | string[];
  anyOf?: JSONSchemaProperty[];
  /** Any other JSON Schema keyword: `oneOf`, `enum`, `allOf`, `const`, `id`, ... */
  [keyword: string]: unknown;
};

/**
 * The JSON Schema document produced by `library.toJSONSchema()`.
 * All component schemas live in `$defs`, keyed by component name.
 */
export interface LibraryJSONSchema {
  $defs?: Record<string, JSONSchemaDef>;
  /** Component names as keys. Other `$defs` are data shapes. */
  properties?: Record<string, unknown>;
}

/** Scalar JSON Schema types we can reliably check a positional literal against. */
export type ScalarParamType = "string" | "number" | "boolean";

export interface ParamDef {
  /** Parameter name, e.g. "title", "columns". */
  name: string;
  /** Whether the parameter is required by the component. */
  required: boolean;
  /** Default value from JSON Schema — used when the required field is missing/null. */
  defaultValue?: unknown;
  /** The raw JSON Schema fragment for this param. */
  schema?: unknown;
}

export type ParamMap = Map<string, { params: ParamDef[] }>;

/**
 * A fully resolved component node from the parser.
 *
 * The parser converts layout language text into a tree of these nodes.
 * Each node represents one component invocation with its positional
 * arguments mapped into named `props` via the library's Zod key order.
 */
export interface ElementNode {
  type: "element";
  /** Source variable name (e.g. "header" from `header = TextContent(...)`). Undefined for inline components. */
  statementId?: string;
  /** The component call's id: its statement's name, or `name.n` for the nth call inside statement `name`. */
  componentId?: string;
  /** Component name as defined in the library (e.g. "Table", "BarChart"). */
  typeName: string;
  /** Named props produced by positional-to-named mapping in the parser. */
  props: Record<string, unknown>;
  /**
   * True when the parser hasn't received all tokens for this node yet
   * (streaming in progress).
   */
  partial: boolean;
  /**
   * False when all props are static literals — evaluation can be skipped.
   * Undefined is treated as true (dynamic) for backward compatibility.
   */
  hasDynamicProps?: boolean;
}

export function isElementNode(value: unknown): value is ElementNode {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const node = value as Record<string, unknown>;
  return (
    node.type === "element" &&
    typeof node.typeName === "string" &&
    typeof node.props === "object" &&
    node.props !== null &&
    typeof node.partial === "boolean"
  );
}

/**
 * Validation error codes for schema-related issues.
 */
export type ValidationErrorCode =
  | "missing-required"
  | "null-required"
  | "unknown-component"
  | "inline-reserved"
  | "excess-args"
  | "type-mismatch"
  | "unknown-function"
  | "query-cycle"
  | "no-root";

/**
 * A prop validation error. Components with missing required props are
 * dropped from the output tree and errors are recorded here.
 */
export interface ValidationError {
  /** Machine-readable error code. */
  code: ValidationErrorCode;
  /** Component type name, e.g. "Header", "BarChart". */
  component: string;
  /** JSON Pointer path within the props object, e.g. "/title", "". */
  path: string;
  /** Human-readable error message. */
  message: string;
  /** Statement name that triggered the error (e.g. "header", "chart"). */
  statementId?: string;
  /** "warning" when the program still renders (e.g. the `no-root` fallback); absent means error. */
  severity?: "warning";
}

export interface MaterializeCtx {
  syms: Map<string, ASTNode>;
  cat: ParamMap | undefined;
  errors: ValidationError[];
  unres: string[];
  visited: Set<string>;
  partial: boolean;
  /** Tracks which statement is currently being materialized (for error attribution). */
  currentStatementId?: string;
  /** Statement IDs not yet reached — delete as they're touched. Remaining = orphaned. */
  unreached?: Set<string>;
  /** Per-pass cache of resolved refs, keyed by statement name. */
  memo?: Map<string, unknown>;
}
/**
 * The output of a single `parser.parse(text)` call.
 *
 * During streaming, each chunk produces a new ParseResult as the
 * accumulated text is re-parsed. The `root` progressively resolves
 * from null → partial tree → complete tree.
 */
export interface ParseResult {
  /** The root ElementNode (typically a Root component), or null if parsing hasn't produced one yet. */
  root: ElementNode | null;
  meta: {
    /** True if the parser detected truncated/incomplete input. */
    incomplete: boolean;
    /** Names of references used but not yet defined (dropped as null in output). */
    unresolved: string[];
    /** Names of value statements defined but not reachable from root. Excludes $state, Query, and Mutation declarations. */
    orphaned: string[];
    /** Total number of `identifier = Expression` statements parsed. */
    statementCount: number;
    /**
     * Prop validation errors. Components with missing required props are
     * redacted (dropped as null) and listed here.
     */
    errors: ValidationError[];
  };
}
