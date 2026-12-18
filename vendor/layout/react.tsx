// Adapted from Thesys Inc. 1.3.1, revision ddaec48. MIT, see LICENSE.
"use client";
import React, {
  Component,
  Fragment,
  createContext,
  useContext,
  useMemo,
  type ComponentPropsWithRef,
} from "react";
import type { Library, ComponentRenderer } from "./library";
import { createStreamingParser } from "./parser/parser";
import { isElementNode, type ElementNode } from "./parser/types";
export { defineComponent, createLibrary } from "./library";

const LibraryContext = createContext<Library | null>(null);

// ─── Error boundary ───

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Error boundary that intentionally shows the last successfully rendered
 * children when a render error occurs. This "show last good state" behavior
 * prevents the UI from going blank during streaming or transient evaluation
 * errors, and auto-recovers when new valid children arrive.
 */
class ElementErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  private lastValidChildren: React.ReactNode = null;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidMount(): void {
    if (!this.state.hasError) {
      this.lastValidChildren = this.props.children;
    }
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (!this.state.hasError) {
      this.lastValidChildren = this.props.children;
    }
    if (this.state.hasError && prevProps.children !== this.props.children) {
      this.setState({ hasError: false });
    }
  }
  render() {
    if (this.state.hasError) {
      return this.lastValidChildren;
    }
    return this.props.children;
  }
}

// ─── Internal rendering ───

/**
 * Recursively renders a parsed value (element, array, primitive)
 * into React nodes.
 */
function renderDeep(value: unknown): React.ReactNode {
  if (value == null) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return String(value);

  if (Array.isArray(value)) {
    return value.map((v, i) => <Fragment key={i}>{renderDeep(v)}</Fragment>);
  }

  if (typeof value === "object" && value !== null) {
    const obj = value as Record<string, unknown>;
    if (obj.type === "element") {
      return <RenderNode node={obj as unknown as ElementNode} />;
    }
  }

  return null;
}

/**
 * True when two values render the same: equal plain data, with elements compared on what
 * RenderNodeInner reads (typeName, statementId, props). `partial` is skipped: the parser sets
 * it on every element of a pass, so it flips for finished elements while later ones stream.
 */
function rendersSame(a: unknown, b: unknown, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  // Deeper than any program builds, e.g. a cyclic value from a library function: re-render
  if (depth > 64) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++)
      if (!rendersSame(a[i], b[i], depth + 1)) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  // Only real elements: plain data may have `type: "element"` too
  if (isElementNode(a) || isElementNode(b)) {
    return (
      isElementNode(a) &&
      isElementNode(b) &&
      a.typeName === b.typeName &&
      a.statementId === b.statementId &&
      a.componentId === b.componentId &&
      rendersSame(a.props, b.props, depth + 1)
    );
  }
  // Class instances (dates, maps, values from library functions) compare by identity
  const proto = Object.getPrototypeOf(a);
  if (
    proto !== Object.getPrototypeOf(b) ||
    (proto !== Object.prototype && proto !== null)
  ) {
    return false;
  }
  // Same keys in the same order: components may iterate an object's keys
  const keys = Object.keys(a);
  const keysB = Object.keys(b);
  if (keys.length !== keysB.length) return false;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]!;
    if (k !== keysB[i]) return false;
    if (
      !rendersSame(
        (a as Record<string, unknown>)[k],
        (b as Record<string, unknown>)[k],
        depth + 1,
      )
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Renders a single ElementNode. Memoized: an element a chunk leaves unchanged renders the
 * same (rendersSame), so it skips rendering; a store, query or context change re-renders
 * every node.
 */
const RenderNode = React.memo(
  function RenderNode({ node }: { node: ElementNode }) {
    const library = useContext(LibraryContext);
    if (!library) return null;
    const Comp = library.components[node.typeName]?.component as
      ComponentRenderer | undefined;

    if (!Comp) return null;

    return (
      <ElementErrorBoundary>
        <RenderNodeInner el={node} Comp={Comp} />
      </ElementErrorBoundary>
    );
  },
  (prev, next) => rendersSame(prev.node, next.node),
);
function RenderNodeInner({
  el,
  Comp,
}: {
  el: ElementNode;
  Comp: ComponentRenderer;
}) {
  return (
    <Comp
      props={el.props}
      renderNode={renderDeep}
      statementId={el.statementId}
    />
  );
}
type ViewProps = ComponentPropsWithRef<"div"> & {
  /** Fades content while queries load. Omit to leave opacity untouched. */
  dimmed?: boolean;
};

function View({ dimmed, style, ...props }: ViewProps) {
  return (
    <div
      {...props}
      style={
        dimmed === undefined
          ? style
          : {
              opacity: dimmed ? 0.7 : 1,
              transition: "opacity 0.2s ease",
              ...style,
            }
      }
    />
  );
}

interface RendererProps {
  response: string | null;
  library: Library;
  isStreaming?: boolean;
}

// The host validates programs before mounting. During a stream, set() reuses
// finished statements and resets its buffer when an edit replaces the root.
export function Renderer({
  response,
  library,
  isStreaming = false,
}: RendererProps) {
  const schema = useMemo(() => library.toJSONSchema(), [library]);
  const sp = useMemo(
    () => createStreamingParser(schema, library.root),
    [schema, library.root],
  );
  const root = useMemo(() => {
    if (!response) return null;
    try {
      return sp.set(response).root;
    } catch (error) {
      if (!isStreaming) throw error;
      return null;
    }
  }, [sp, response, isStreaming]);
  if (!root) return null;
  return (
    <LibraryContext.Provider value={library}>
      <View aria-busy={false} style={{ position: "relative" }}>
        <View dimmed={false}>
          <RenderNode node={root} />
        </View>
      </View>
    </LibraryContext.Provider>
  );
}
