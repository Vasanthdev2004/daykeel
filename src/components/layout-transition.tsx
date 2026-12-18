/* Adapted from ibelick/motion-primitives components/core/animated-group.tsx
 * @ 120f64f, MIT. See LICENSE.composer. */
"use client";

import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import { useId, type ReactNode } from "react";

// Group by statement identity instead of array position so an incremental
// layout edit can move a live input without recreating it or losing focus.
export function LayoutTransition({
  items,
  renderNode,
}: {
  items: readonly { typeName: string; statementId?: string }[];
  renderNode: (item: unknown) => ReactNode;
}) {
  const id = useId();
  const reduced = useReducedMotion();
  const keys = items.map(
    (node, index) => node.typeName + "-" + (node.statementId ?? index),
  );
  const order = keys.join("/");
  return (
    <LayoutGroup id={id}>
      {items.map((node, index) => (
        <motion.div
          key={keys[index]}
          className="min-w-0 empty:hidden"
          layout={reduced ? false : "position"}
          layoutDependency={order}
          initial={reduced ? false : { opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: reduced ? 0 : 0.16,
            delay: reduced ? 0 : Math.min(index, 3) * 0.025,
            ease: [0.2, 0, 0, 1],
            layout: { duration: 0.2, ease: [0.2, 0, 0, 1] },
          }}
        >
          {renderNode(node)}
        </motion.div>
      ))}
    </LayoutGroup>
  );
}
