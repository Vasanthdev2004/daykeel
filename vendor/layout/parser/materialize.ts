// Adapted from Thesys Inc. 1.3.1, revision ddaec48. MIT, see LICENSE.
// ─────────────────────────────────────────────────────────────────────────────
// Schema-aware materialization — single-pass lowering
// ─────────────────────────────────────────────────────────────────────────────

import type { ASTNode } from "./ast";
import { isElementNode, type ElementNode, type MaterializeCtx } from "./types";
import {
  buildParamsSignature,
  INVALID,
  pushValidationIssue,
  resolveInvalidValue,
  validateSchemaValue,
} from "./validation";

/**
 * Tag an element with the statement it came from. An element already tagged with another
 * statement is a shared memoized node reached through an alias (`b = a`): copy it.
 */
export function withStatementId(el: ElementNode, id: string): ElementNode {
  if (el.statementId === undefined || el.statementId === id) {
    el.statementId = id;
    return el;
  }
  return { ...el, statementId: id };
}

/**
 * Resolve a reference from the symbol table and detect cycles.
 *
 * Memoized per pass: a statement used many times materializes once (shared refs are otherwise
 * exponential) and reports its errors once. A result that met an unresolved or cyclic ref
 * depends on the path, so it is not memoized. Validation copies on write, so a shared result
 * is never pruned in place.
 */
function resolveRef(name: string, ctx: MaterializeCtx): unknown {
  if (ctx.visited.has(name) || !ctx.syms.has(name)) {
    ctx.unres.push(name);
    return null;
  }
  const target = ctx.syms.get(name)!;
  ctx.unreached?.delete(name);
  const memo = (ctx.memo ??= new Map());
  if (memo.has(name)) return memo.get(name);
  ctx.visited.add(name);
  try {
    return withStatement(ctx, name, () => {
      const unresBefore = ctx.unres.length;
      let value = materializeValue(target, ctx);
      if (isElementNode(value)) value = withStatementId(value, name);
      if (ctx.unres.length === unresBefore) memo.set(name, value);
      return value;
    });
  } finally {
    ctx.visited.delete(name);
  }
}

/** Run fn with ctx.currentStatementId set to id, so the issues it reports name that statement. */
export function withStatement<R>(
  ctx: MaterializeCtx,
  id: string,
  fn: () => R,
): R {
  const prev = ctx.currentStatementId;
  ctx.currentStatementId = id;
  try {
    return fn();
  } finally {
    ctx.currentStatementId = prev;
  }
}

export function materializeValue(node: ASTNode, ctx: MaterializeCtx): unknown {
  switch (node.k) {
    // ── Ref resolution ───────────────────────────────────────────────────
    case "Ref":
      return resolveRef(node.n, ctx);

    // ── Literals → plain values ──────────────────────────────────────────
    case "Str":
      return node.v;
    case "Num":
      return node.v;
    case "Bool":
      return node.v;
    case "Null":
      return null;
    case "Ph":
      return null;

    // ── Collections ──────────────────────────────────────────────────────
    case "Arr": {
      const items: unknown[] = [];
      for (const e of node.els) {
        // Drop unresolved placeholders from arrays
        if (e.k === "Ph") continue;
        const value = materializeValue(e, ctx);
        // Drop null entries from component/ref resolution (incomplete props, unresolved refs, unknown components)
        if (value === null && (e.k === "Comp" || e.k === "Ref")) continue;
        items.push(value);
      }
      return items;
    }
    case "Obj": {
      const o: Record<string, unknown> = {};
      for (const [k, v] of node.entries) o[k] = materializeValue(v, ctx);
      return o;
    }

    // ── Component nodes ──────────────────────────────────────────────────
    case "Comp": {
      const { name, args } = node;

      if (node.fn) {
        pushValidationIssue(ctx, name, "", { code: "unknown-function" });
        return null;
      }

      const def = ctx.cat?.get(name);
      const props: Record<string, unknown> = {};

      if (def) {
        // Set when a REQUIRED prop holds invalid data with no default to fall
        // back on — the only case where invalidity reaches the component itself.
        let dropComponent = false;
        // Catalog component: map positional args → named props
        for (let i = 0; i < def.params.length && i < args.length; i++) {
          const param = def.params[i];
          const value = materializeValue(args[i], ctx);
          props[param.name] = value;
          if (param.schema === undefined) continue;
          // Single validation entry point: scalar leaf type/enum for simple
          // props, recursive key/type checks (with pruning) for nested shapes.
          let next = validateSchemaValue(
            value,
            param.schema,
            name,
            `/${param.name}`,
            ctx,
          );
          if (next === INVALID) {
            // Invalid prop value (error already reported). Same resolution rule as
            // every nested edge; propagation here means dropping the component.
            next = resolveInvalidValue(param.required, param.defaultValue);
            if (next === INVALID) dropComponent = true;
            else if (next === undefined) delete props[param.name];
          }
          if (next !== INVALID && next !== undefined) props[param.name] = next;
        }

        // Report excess positional args (extra args are silently dropped)
        if (args.length > def.params.length) {
          pushValidationIssue(ctx, name, "", {
            code: "excess-args",
            declared: def.params.length,
            got: args.length,
          });
        }

        // Validate required props — try defaultValue first before dropping
        const missingRequired = def.params.filter(
          (p) => p.required && (!(p.name in props) || props[p.name] === null),
        );
        if (missingRequired.length) {
          const stillInvalid = missingRequired.filter((p) => {
            if (p.defaultValue !== undefined) {
              props[p.name] = p.defaultValue;
              return false;
            }
            return true;
          });
          if (stillInvalid.length) {
            for (const p of stillInvalid) {
              pushValidationIssue(ctx, name, `/${p.name}`, {
                code: p.name in props ? "null-required" : "missing-required",
                signature: buildParamsSignature(name, def.params),
              });
            }
            return null;
          }
        }

        // A required prop with unsalvageable data (no default) drops the
        // component — its error was already reported during validation.
        if (dropComponent) return null;
      } else {
        // Unknown component: error and drop from tree
        pushValidationIssue(ctx, name, "", {
          code: "unknown-component",
          available: ctx.cat && [...ctx.cat.keys()],
        });
        return null;
      }

      return {
        type: "element",
        typeName: name,
        props,
        partial: ctx.partial,
        hasDynamicProps: false,
        ...(node.componentId ? { componentId: node.componentId } : {}),
      };
    }

    // Dynamic expressions and external actions are outside the layout grammar.
    default:
      return null;
  }
}
