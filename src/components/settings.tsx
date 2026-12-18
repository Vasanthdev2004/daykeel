"use client";

import {
  Plug,
  Palette,
  Keyboard,
  SlidersHorizontal,
  Database,
} from "lucide-react";
import {
  SettingsPanel,
  type SettingsCategory,
} from "@/shell/components/settings/SettingsPanel";
import { Button } from "@/shell/components/ui/button";
import { Badge } from "@/shell/components/ui/badge";
import { Kbd } from "@/shell/components/ui/kbd";
import { Switch } from "@/shell/components/ui/switch";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import type { ProviderState } from "@/lib/providers";
import { ProviderSettingsPanel } from "@/shell/components/settings/ProviderSettingsPanel";
import { useWork } from "./context";
import { defaults, type Preferences } from "./preferences";

export function ReportingCurrency({ compact = false }: { compact?: boolean }) {
  const { preferences, changePreferences } = useWork();
  return (
    <ChoiceSelect<Preferences["currency"]>
      value={preferences.currency}
      compact={compact}
      label="Reporting currency"
      items={[
        { value: "USD", label: "USD" },
        { value: "EUR", label: "EUR" },
        { value: "JPY", label: "JPY" },
      ]}
      onChange={(currency) => changePreferences({ currency })}
    />
  );
}

export function Settings({
  state,
  onProviders,
  initialCategory,
  onClose,
}: {
  state: ProviderState;
  onProviders: (settings: ProviderState) => void;
  initialCategory?: string;
  onClose: () => void;
}) {
  const { preferences: p, changePreferences: change, openLibrary } = useWork();
  function reset(key: keyof Preferences) {
    return p[key] === defaults[key]
      ? undefined
      : () => change({ [key]: defaults[key] });
  }
  const categories: SettingsCategory[] = [
    {
      title: "General",
      icon: SlidersHorizontal,
      sections: [
        {
          title: "Composer",
          rows: [
            {
              title: "Prompt suggestions",
              onReset: reset("suggestions"),
              resetLabel: "Reset prompt suggestions",
              description: "Show follow-up questions above the composer.",
              control: (
                <Switch
                  aria-label="Prompt suggestions"
                  checked={p.suggestions}
                  onCheckedChange={(suggestions) => change({ suggestions })}
                />
              ),
            },
            {
              title: "Send with Enter",
              onReset: reset("enterToSend"),
              resetLabel: "Reset send with enter",
              description:
                "When off, use Ctrl or ⌘ with Enter to send. Shift + Enter always adds a new line.",
              control: (
                <Switch
                  aria-label="Send with Enter"
                  checked={p.enterToSend}
                  onCheckedChange={(enterToSend) => change({ enterToSend })}
                />
              ),
            },
          ],
        },
        {
          title: "Review",
          rows: [
            {
              title: "Draft language",
              description:
                "Use this language and regional formatting for client payment requests.",
              onReset: reset("draftLanguage"),
              resetLabel: "Reset draft language",
              control: (
                <ChoiceSelect<Preferences["draftLanguage"]>
                  label="Draft language"
                  items={[
                    { value: "en", label: "English" },
                    { value: "ta", label: "தமிழ்" },
                    { value: "es", label: "Español" },
                    { value: "fr", label: "Français" },
                  ]}
                  value={p.draftLanguage}
                  onChange={(draftLanguage) => change({ draftLanguage })}
                />
              ),
            },
            {
              title: "Reporting currency",
              onReset: reset("currency"),
              resetLabel: "Reset reporting currency",
              description:
                "Compare sample balances in this currency. In Personal, choose the reporting currency in Review.",
              control: <ReportingCurrency />,
            },
          ],
        },
      ],
    },
    {
      title: "Providers",
      icon: Plug,
      sections: [
        {
          title: "Providers",
          rows: [],
          keywords:
            "model API key sign in login GPT ChatGPT OpenAI Codex Anthropic Claude Code OpenCode OAuth Google Gemini OpenRouter DeepSeek Groq Mistral xAI",
          content: (
            <ProviderSettingsPanel state={state} onChange={onProviders} />
          ),
        },
      ],
    },
    {
      title: "Appearance",
      icon: Palette,
      sections: [
        {
          title: "Theme",
          rows: [
            {
              title: "Color scheme",
              onReset: reset("theme"),
              resetLabel: "Reset color scheme",
              description: "Choose a theme or follow your device.",
              control: (
                <ChoiceSelect<Preferences["theme"]>
                  label="Color scheme"
                  items={[
                    { label: "System", value: "system" },
                    { label: "Light", value: "light" },
                    { label: "Dark", value: "dark" },
                  ]}
                  value={p.theme}
                  onChange={(theme) => change({ theme })}
                />
              ),
            },
          ],
        },
        {
          title: "Layout",
          rows: [
            {
              title: "Decision width",
              onReset: reset("width"),
              resetLabel: "Reset decision width",
              description:
                "Adjust the space available for cards and the composer on larger screens.",
              control: (
                <ChoiceSelect<Preferences["width"]>
                  label="Decision width"
                  items={[
                    { label: "Comfortable", value: "comfortable" },
                    { label: "Wide", value: "wide" },
                    { label: "Full width", value: "full" },
                  ]}
                  value={p.width}
                  onChange={(width) => change({ width })}
                />
              ),
            },
          ],
        },
      ],
    },
    {
      title: "Keyboard shortcuts",
      icon: Keyboard,
      sections: [
        {
          title: "Navigation",
          rows: [
            {
              title: "All commands",
              control: <Kbd variant="outline">Ctrl / ⌘ + K</Kbd>,
            },
            {
              title: "Open settings",
              control: <Kbd variant="outline">Ctrl / ⌘ + ,</Kbd>,
            },
            {
              title: "Toggle sidebar",
              control: <Kbd variant="outline">Ctrl / ⌘ + B</Kbd>,
            },
            {
              title: "Find a setting",
              control: <Kbd variant="outline">/</Kbd>,
            },
            {
              title: "Close a menu or panel",
              control: <Kbd variant="outline">Esc</Kbd>,
            },
          ],
        },
        {
          title: "Decisions",
          rows: [
            {
              title: "Move the focused invoice",
              control: <Kbd variant="outline">← / →</Kbd>,
            },
            {
              title: "Rename the focused decision",
              control: <Kbd variant="outline">F2</Kbd>,
            },
            {
              title: "Stop generation",
              control: <Kbd variant="outline">Esc</Kbd>,
            },
            {
              title: "Send a question",
              control: (
                <Kbd variant="outline">
                  {p.enterToSend ? "Enter" : "Ctrl / ⌘ + Enter"}
                </Kbd>
              ),
            },
            {
              title: "Add a new line",
              control: <Kbd variant="outline">Shift + Enter</Kbd>,
            },
          ],
        },
      ],
    },
    {
      title: "Data and privacy",
      icon: Database,
      sections: [
        {
          title: "Data on this device",
          rows: [
            {
              title: "Private backup",
              description:
                "Download all workspaces or review a saved backup before restoring it.",
              control: (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => openLibrary("backup")}
                >
                  Backup and restore
                </Button>
              ),
            },
            {
              title: "Workspace storage",
              description:
                "This browser stores transactions, source file names, decisions and preferences locally in plain text. Resetting one workspace leaves the others unchanged.",
            },
            {
              title: "Exchange rates",
              description:
                "Automatic rates are optional for each account. When you request rates, Frankfurter receives currency pairs and dates. Account names, amounts and statement entries stay in this browser.",
            },
            {
              title: "Layout generation",
              description:
                "Personal sends your question and layout IDs. The samples also send dates and the date lock. Transactions and calculations stay on this device. Keep sensitive details out of questions.",
              control: <Badge variant="secondary">Live layouts</Badge>,
            },
          ],
        },
      ],
    },
  ];
  return (
    <SettingsPanel
      categories={categories}
      initialCategory={initialCategory}
      onClose={onClose}
      canReset={JSON.stringify(p) !== JSON.stringify(defaults)}
      onReset={() => change(defaults)}
    />
  );
}
