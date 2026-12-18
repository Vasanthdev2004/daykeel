// Adapted from Thesys Inc. 1.3.1, revision ddaec48. MIT, see LICENSE.
import { object as zObject } from "zod/v4";
import * as z from "zod/v4/core";
import type { ReactNode, FC } from "react";
import type { LibraryJSONSchema } from "./parser/types";
/**
 * Runtime shape of a parsed sub-component element as seen by parent renderers.
 */
export type SubComponentOf<P> = {
  type: "element";
  typeName: string;
  props: P;
  partial: boolean;
};

export interface ComponentRenderProps<P = Record<string, unknown>> {
  props: P;
  renderNode: (value: unknown) => ReactNode;
  statementId?: string;
}
export type ComponentRenderer<P = Record<string, unknown>> = FC<
  ComponentRenderProps<P>
>;
export interface DefinedComponent<T extends z.$ZodObject = z.$ZodObject> {
  name: string;
  props: T;
  description: string;
  component: ComponentRenderer<z.infer<T>>;
  /** Use in parent schemas: `z.array(ChildComponent.ref)` */
  ref: z.$ZodType<SubComponentOf<T extends z.$ZodType<infer O> ? O : unknown>>;
}
export function defineComponent<T extends z.$ZodObject>(config: {
  name: string;
  props: T;
  description: string;
  component: ComponentRenderer<z.infer<T>>;
}): DefinedComponent<T> {
  if (!("_zod" in config.props))
    throw new Error("Component " + config.name + " requires a Zod 4 object.");
  return {
    ...config,
    ref: config.props as unknown as z.$ZodType<
      SubComponentOf<T extends z.$ZodType<infer O> ? O : unknown>
    >,
  };
}

// Definitions have different prop types. Only the renderer, after the parser
// validates props against the matching schema, can invoke a registered entry.
interface RegisteredComponent {
  name: string;
  description: string;
  props: z.$ZodObject;
  component: ComponentRenderer<never>;
}
export interface Library {
  root?: string;
  components: Record<string, RegisteredComponent>;
  toJSONSchema(): LibraryJSONSchema;
}
export function createLibrary(input: {
  root?: string;
  components: RegisteredComponent[];
}): Library {
  const componentsRecord: Library["components"] = Object.create(null);
  const reg = z.registry<{ id: string }>();
  for (const comp of input.components) {
    reg.add(comp.props as z.$ZodType, { id: comp.name });
    componentsRecord[comp.name] = comp;
  }

  if (input.root && !componentsRecord[input.root]) {
    const available = Object.keys(componentsRecord).join(", ");
    throw new Error(
      `[createLibrary] Root component "${input.root}" was not found in components. Available components: ${available}`,
    );
  }
  return {
    root: input.root,
    components: componentsRecord,
    toJSONSchema: buildJSONSchema,
  };
  function buildJSONSchema(): LibraryJSONSchema {
    const combinedSchema = zObject(
      Object.fromEntries(
        Object.entries(componentsRecord).map(([k, v]) => [k, v.props]),
      ),
    );
    const schema = z.toJSONSchema(combinedSchema, {
      metadata: reg,
    }) as LibraryJSONSchema;
    // zod only serializes what lives on the zod schemas / the metadata
    // registry, so component descriptions (a defineComponent field) must be
    // merged in explicitly — without this the serialized library loses them.
    for (const [name, comp] of Object.entries(componentsRecord)) {
      const def = schema.$defs?.[name];
      if (def && comp.description) def.description = comp.description;
    }
    return schema;
  }
}
