/*
  PromptSuggestion, adapted from Prompt Kit (ibelick/prompt-kit), components/prompt-kit/prompt-suggestion.tsx
  at commit 5a9496635cc0e1bf7679fe2a9e35d9b36b99c08a, the same commit Daykeel's own composer is adapted from.
  MIT License, Copyright (c) 2025 Julien Thibeaut; full text in ./LICENSE.md.

  Changes: the shadcn Button and Tailwind classes are replaced by plain CSS on the page's tokens
  (public/site.css, .pk-suggestion); the variant and size props are dropped (one outline pill, as the app
  draws its next steps); an optional leading icon and aria-disabled for a step the page only shows.
  The highlight mode keeps the original logic: the matched part of the text is set in the full ink.
*/
import type { ButtonHTMLAttributes, ReactNode } from "react";

export type PromptSuggestionProps = {
  children: ReactNode;
  className?: string;
  highlight?: string;
  icon?: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>;

export function PromptSuggestion({ children, className, highlight, icon, ...props }: PromptSuggestionProps) {
  const isHighlightMode = highlight !== undefined && highlight.trim() !== "";
  const content = typeof children === "string" ? children : "";
  const cls = ["pk-suggestion", className].filter(Boolean).join(" ");

  if (!isHighlightMode || !content) {
    return (
      <button type="button" className={cls} {...props}>
        {icon}
        {children}
      </button>
    );
  }

  const trimmedHighlight = highlight.trim();
  const contentLower = content.toLowerCase();
  const highlightLower = trimmedHighlight.toLowerCase();
  const index = contentLower.indexOf(highlightLower);
  if (index === -1) {
    return (
      <button type="button" className={`${cls} pk-suggestion--hl`} {...props}>
        {icon}
        {content}
      </button>
    );
  }
  const actualHighlightedText = content.substring(index, index + highlightLower.length);
  const before = content.substring(0, index);
  const after = content.substring(index + actualHighlightedText.length);
  return (
    <button type="button" className={`${cls} pk-suggestion--hl`} {...props}>
      {icon}
      {before && <span className="pk-suggestion__rest">{before}</span>}
      <span className="pk-suggestion__match">{actualHighlightedText}</span>
      {after && <span className="pk-suggestion__rest">{after}</span>}
    </button>
  );
}

export default PromptSuggestion;
