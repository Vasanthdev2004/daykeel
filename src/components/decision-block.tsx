import type { ComponentType } from "react";
import { z } from "zod/v4";
import { blocks, type Block } from "@/lib/layout-language";
import { defineComponent } from "@/lib/openui";

// The planner and the standalone sample share the same catalog IDs. Amounts
// and callbacks stay in React context, outside the OpenUI program.
export function bind(key: Block, Component: ComponentType) {
  const [name, id] = blocks[key].split(/\("|"\)/);
  return defineComponent({
    name,
    description: name + " for " + id,
    props: z.object({ id: z.literal(id) }),
    component: ({ props }) => (props.id === id ? <Component /> : null),
  });
}
