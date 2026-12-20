"use client";

import { useState } from "react";
import { ChevronDown, Copy, Download } from "lucide-react";
import { Button } from "@/shell/components/ui/button";
import { Checkbox } from "@/shell/components/ui/checkbox";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/shell/components/ui/collapsible";
import { Label } from "@/shell/components/ui/label";
import { Textarea } from "@/shell/components/ui/textarea";

const questions = [
  "What would you do about the camera, and why?",
  "What, if anything, was unclear or hard to do?",
  "Would you use Daykeel for your work? Why or why not?",
];

const consent = "Daykeel may quote my answers anonymously in its public demo.";

export default function TryFeedback() {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [quote, setQuote] = useState(false);
  const [copy, setCopy] = useState<"idle" | "copied" | "blocked">("idle");
  const answered = questions.filter((q) => answers[q]?.trim());
  const summary = [
    "Daykeel · Late invoice sample",
    ...answered.map((q) => q + "\n" + answers[q].trim()),
    quote ? consent : "Please keep my answers private. Do not quote me.",
  ].join("\n\n");

  function download() {
    const file = new Blob([summary], { type: "text/plain;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = "daykeel-feedback.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  return (
    <Collapsible className="mx-auto w-full max-w-xl text-sm">
      <CollapsibleTrigger
        render={
          <Button variant="ghost-muted" size="sm-touch" className="group" />
        }
      >
        Give feedback
        <ChevronDown className="group-data-open:rotate-180" />
      </CollapsibleTrigger>
      <CollapsiblePanel animate={false}>
        <div className="grid gap-4 p-2">
          <p className="text-muted-foreground">
            Answer any question. Leave out names and financial details. Daykeel
            won’t save or send your answers. Copy or download them to share with
            the person who invited you.
          </p>
          {questions.map((question) => (
            <Label key={question} className="grid gap-2 leading-snug">
              {question}
              <Textarea
                autoComplete="off"
                rows={2}
                className="font-normal"
                value={answers[question] ?? ""}
                onChange={(event) => {
                  setCopy("idle");
                  setAnswers({ ...answers, [question]: event.target.value });
                }}
              />
            </Label>
          ))}
          <Label className="items-start leading-snug font-normal">
            <Checkbox
              className="mt-0.5"
              checked={quote}
              onCheckedChange={(checked) => {
                setCopy("idle");
                setQuote(checked);
              }}
            />
            {consent}
          </Label>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm-touch"
              disabled={!answered.length}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(summary);
                  setCopy("copied");
                } catch {
                  setCopy("blocked");
                }
              }}
            >
              <Copy /> Copy feedback
            </Button>
            <Button
              size="sm-touch"
              variant="outline"
              disabled={!answered.length}
              onClick={download}
            >
              <Download /> Download .txt
            </Button>
            <Button
              size="sm-touch"
              variant="ghost-muted"
              onClick={() => {
                setAnswers({});
                setQuote(false);
                setCopy("idle");
              }}
            >
              Clear
            </Button>
          </div>
          <div role="status" className="text-muted-foreground empty:hidden">
            {copy === "copied" &&
              "Feedback copied. Paste it wherever you want to share it."}
            {copy === "blocked" &&
              "Clipboard unavailable. Download the file or copy the text below."}
          </div>
          {copy === "blocked" && (
            <Textarea
              aria-label="Feedback to copy"
              readOnly
              value={summary}
              rows={5}
            />
          )}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}
