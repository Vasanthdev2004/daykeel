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

// A paragraph that reads itself in while the section is pinned (components/Motion.tsx): each word
// rises out of a blur, and the parts between the words pop in beside them. A part is plain text, a
// picture from /public/art, a small balance line that draws itself, or a word set as a button.
// `tight` drops the space after a part, for the punctuation that follows it.
export type Part = string | { img: string; tight?: boolean } | { spark: true; tight?: boolean } | { pill: string; tight?: boolean };

export function Words({ parts }: { parts: Part[] }) {
  return (
    <span aria-hidden="true">
      {parts.map((part, i) => {
        if (typeof part === "string")
          return part
            .split(" ")
            .filter(Boolean)
            .map((w, j) => (
              <span key={`${i}-${j}`}>
                <span className="wd">{w}</span>{" "}
              </span>
            ));
        const gap = part.tight ? "" : " ";
        if ("img" in part)
          return (
            <span key={i}>
              <span className="wd wd--chip">
                <img src={`/art/${part.img}.webp`} alt="" width={96} height={96} loading="lazy" draggable={false} />
              </span>
              {gap}
            </span>
          );
        if ("spark" in part)
          return (
            <span key={i}>
              <span className="wd wd--chip wd--spark">
                <svg viewBox="0 0 64 28" aria-hidden="true">
                  <path d="M2 23H62" className="wd-spark__reserve" />
                  <path d="M2 9H17V19H33V13H45V5H62" className="wd-spark__line" pathLength={1} data-draw="" />
                </svg>
              </span>
              {gap}
            </span>
          );
        return (
          <span key={i}>
            <span className="wd wd--pill">{part.pill}</span>
            {gap}
          </span>
        );
      })}
    </span>
  );
}
