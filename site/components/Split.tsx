// Text split into words and letters for the scroll animations (components/Motion.tsx). The real
// text stays in a visually hidden span, so a screen reader and a crawler read one clean line; the
// letter spans are aria-hidden.
import type { ReactNode } from "react";

export function Split({ text }: { text: string }) {
  const words = text.split(" ");
  return (
    <span className="sp" aria-hidden="true">
      {words.map((w, i) => (
        <span key={i}>
          <span className="w">
            {Array.from(w).map((c, j) => (
              <span className="ch" key={j}>
                {c}
              </span>
            ))}
          </span>
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}

// a display heading whose letters rise out of their masks when it scrolls into view
export function Heading({
  id,
  text,
  className = "",
  level = 2,
  children,
}: {
  id?: string;
  text: string;
  className?: string;
  level?: 1 | 2 | 3;
  children?: ReactNode;
}) {
  const Tag = `h${level}` as "h1" | "h2" | "h3";
  return (
    <Tag id={id} className={`v-display ${className}`.trim()} data-split="">
      <span className="v-sr">{text}</span>
      <Split text={text} />
      {children}
    </Tag>
  );
}

// a paragraph whose words light up one by one while the section is pinned
export function Words({ text }: { text: string }) {
  return (
    <span aria-hidden="true">
      {text.split(" ").map((w, i) => (
        <span key={i}>
          <span className="wd">{w}</span>{" "}
        </span>
      ))}
    </span>
  );
}
