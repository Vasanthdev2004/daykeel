/* Adapted from apps/web/src/components/settings/{ThemeSettings,KeybindingsSettings}.tsx
   and apps/mobile/src/features/settings/SettingsKeyboardRouteScreen.tsx
   @ 0cf50e1. MIT, see LICENSE.shell. */
"use client";

import { useState } from "react";

import {
  Plug,
  Smartphone,
  Palette,
  Keyboard,
  SlidersHorizontal,
  Database,
} from "lucide-react";
import {
  SettingsPanel,
  type SettingsCategory,
} from "@/shell/components/settings/SettingsPanel";
import { ThemeModeTiles } from "@/shell/components/settings/ThemeWireframe";
import { SettingsSection } from "@/shell/components/settings/settingsLayout";
import { useMediaQuery } from "@/shell/hooks/useMediaQuery";
import { Button } from "@/shell/components/ui/button";
import { Badge } from "@/shell/components/ui/badge";
import { Kbd, KbdGroup } from "@/shell/components/ui/kbd";
import { Label } from "@/shell/components/ui/label";
import { Radio, RadioGroup } from "@/shell/components/ui/radio-group";
import { Switch } from "@/shell/components/ui/switch";
import { ChoiceSelect } from "@/shell/components/ui/choices";
import type { ProviderState } from "@/lib/providers";
import { ProviderSettingsPanel } from "@/shell/components/settings/ProviderSettingsPanel";
import { DevicePanel } from "./devices";
import { useWork } from "./context";
import { useVault, VaultControls } from "./vault";
import { useVoiceSupport } from "./use-voice-input";
import {
  defaults,
  opensOnToday,
  setOpensOnToday,
  type Preferences,
} from "./preferences";

function Shortcut({ keys }: { keys: string[] }) {
  return (
    <KbdGroup>
      {keys.map((key) => (
        <Kbd variant="outline" key={key}>
          {key}
        </Kbd>
      ))}
    </KbdGroup>
  );
}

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
  storageFailed,
  onProviders,
  initialCategory,
  onClose,
}: {
  state: ProviderState;
  storageFailed?: boolean;
  onProviders: (settings: ProviderState) => void;
  initialCategory?: string;
  onClose: () => void;
}) {
  const { preferences: p, changePreferences: change, openLibrary } = useWork();
  const vault = useVault();
  const linked = state.platform === "linked";
  // Keep the same page when a phone rotates past the desktop breakpoint.
  const compact = useMediaQuery(
    "(width < 48rem), (pointer: coarse) and (max-height: 32rem)",
  );
  const [startToday, setStartToday] = useState(opensOnToday);
  const voiceAvailable =
    useVoiceSupport() &&
    state.platform !== "mobile" &&
    state.platform !== "linked" &&
    state.platform !== "offline";
  function reset(key: keyof Preferences) {
    return p[key] === defaults[key]
      ? undefined
      : () => change({ [key]: defaults[key] });
  }
  const categories: SettingsCategory[] = [
    {
      title: "General",
      icon: SlidersHorizontal,
      group: "Preferences",
      sections: [
        {
          title: "Start",
          rows: [
            {
              title: "Open on Today",
              inline: true,
              onReset: startToday
                ? undefined
                : () => {
                    setOpensOnToday(true);
                    setStartToday(true);
                  },
              resetLabel: "Reset open on Today",
              description:
                "Show your balance and the next 30 days on launch. Turn off to open the plan.",
              control: (
                <Switch
                  className="relative after:absolute after:-inset-2.5"
                  aria-label="Open on Today"
                  checked={startToday}
                  onCheckedChange={(on) => {
                    setOpensOnToday(on);
                    setStartToday(on);
                  }}
                />
              ),
            },
          ],
        },
        {
          title: "Composer",
          rows: [
            {
              title: "Prompt suggestions",
              inline: true,
              onReset: reset("suggestions"),
              resetLabel: "Reset prompt suggestions",
              description: "Show follow-up questions above the composer.",
              control: (
                <Switch
                  className="relative after:absolute after:-inset-2.5"
                  aria-label="Prompt suggestions"
                  checked={p.suggestions}
                  onCheckedChange={(suggestions) => change({ suggestions })}
                />
              ),
            },
            ...(compact
              ? []
              : [
                  {
                    title: "Send with Enter",
                    inline: true,
                    onReset: reset("enterToSend"),
                    resetLabel: "Reset send with enter",
                    description:
                      "Shift + Enter adds a line. When off, send with Ctrl or ⌘ + Enter.",
                    control: (
                      <Switch
                        className="relative after:absolute after:-inset-2.5"
                        aria-label="Send with Enter"
                        checked={p.enterToSend}
                        onCheckedChange={(enterToSend) =>
                          change({ enterToSend })
                        }
                      />
                    ),
                  },
                ]),
          ],
        },
        ...(voiceAvailable
          ? [
              {
                title: "Voice input",
                rows: [
                  {
                    title: "Send after speaking",
                    inline: true,
                    onReset: reset("voiceAutoSend"),
                    resetLabel: "Reset send after speaking",
                    description:
                      "Send the transcript immediately. Turn off to review names and amounts first.",
                    control: (
                      <Switch
                        className="relative after:absolute after:-inset-2.5"
                        aria-label="Send after speaking"
                        checked={p.voiceAutoSend}
                        onCheckedChange={(voiceAutoSend) =>
                          change({ voiceAutoSend })
                        }
                      />
                    ),
                  },
                  {
                    title: "Hold Space to talk",
                    inline: true,
                    onReset: reset("holdToTalk"),
                    resetLabel: "Reset hold space to talk",
                    description:
                      "In an empty composer, hold Space to record and release to transcribe.",
                    control: (
                      <Switch
                        className="relative after:absolute after:-inset-2.5"
                        aria-label="Hold Space to talk"
                        checked={p.holdToTalk}
                        onCheckedChange={(holdToTalk) => change({ holdToTalk })}
                      />
                    ),
                  },
                ],
              },
            ]
          : []),
        {
          title: "Review",
          rows: [
            {
              title: "Draft language",
              description:
                "Language and number format for client payment requests.",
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
                "Currency for sample balances. In Personal, choose one in Review.",
              control: <ReportingCurrency />,
            },
          ],
        },
      ],
    },
    {
      title: "Providers",
      icon: Plug,
      group: "Connections and data",
      sections: [
        {
          title: "Providers",
          rows: [],
          keywords:
            "model API key sign in login GPT ChatGPT OpenAI Codex Anthropic Claude Code OpenCode OAuth Google Gemini OpenRouter DeepSeek Groq Mistral xAI",
          content:
            state.platform === "linked" ? (
              <DevicePanel active={state.active} />
            ) : (
              <ProviderSettingsPanel state={state} onChange={onProviders} />
            ),
        },
      ],
    },
    {
      title: "Appearance",
      icon: Palette,
      group: "Preferences",
      sections: [
        {
          title: "Theme",
          rows: [
            {
              title: "Color scheme",
              onReset: reset("theme"),
              resetLabel: "Reset color scheme",
              children: (
                <ThemeModeTiles
                  compact={compact}
                  value={p.theme}
                  onChange={(theme) => change({ theme })}
                />
              ),
              description: "System follows your device settings.",
              control: !compact && (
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
        ...(compact
          ? []
          : [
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
            ]),
      ],
    },
    {
      title: compact ? "Keyboard" : "Keyboard shortcuts",
      icon: Keyboard,
      group: "Preferences",
      sections: compact
        ? [
            {
              title: "Enter key",
              keywords:
                "shortcuts send with enter send message insert new line shift ctrl return",
              rows: [],
              content: (
                <SettingsSection title="Enter key" compact>
                  <RadioGroup
                    aria-label="Enter key"
                    className="gap-0 divide-y divide-border/50"
                    value={p.enterToSend ? "send" : "newline"}
                    onValueChange={(value) =>
                      change({ enterToSend: value === "send" })
                    }
                  >
                    {[
                      {
                        value: "send",
                        label: "Send message",
                        hint: "Shift + Enter starts a new line.",
                      },
                      {
                        value: "newline",
                        label: "Insert new line",
                        hint: "Tap Send or press Ctrl + Enter to send.",
                      },
                    ].map(({ value, label, hint }) => (
                      <Label
                        key={value}
                        className="min-h-18 cursor-pointer justify-between gap-3 px-4 py-3 font-normal"
                      >
                        <span>
                          <span className="block text-base">{label}</span>
                          <span className="mt-0.5 block text-[13px] leading-normal text-muted-foreground">
                            {hint}
                          </span>
                        </span>
                        <Radio value={value} aria-label={label} />
                      </Label>
                    ))}
                  </RadioGroup>
                </SettingsSection>
              ),
            },
          ]
        : [
            {
              title: "Navigation",
              rows: [
                {
                  title: "All commands",
                  inline: true,
                  control: <Shortcut keys={["Ctrl / ⌘", "K"]} />,
                },
                {
                  title: "Open settings",
                  inline: true,
                  control: <Shortcut keys={["Ctrl / ⌘", ","]} />,
                },
                {
                  title: "Toggle sidebar",
                  inline: true,
                  control: <Shortcut keys={["Ctrl / ⌘", "B"]} />,
                },
                {
                  title: "Find a setting",
                  inline: true,
                  control: <Shortcut keys={["/"]} />,
                },
                {
                  title: "Close a menu or panel",
                  inline: true,
                  control: <Shortcut keys={["Esc"]} />,
                },
              ],
            },
            {
              title: "Decisions",
              rows: [
                {
                  title: "Move the focused invoice",
                  inline: true,
                  control: <Shortcut keys={["← / →"]} />,
                },
                {
                  title: "Rename the focused decision",
                  inline: true,
                  control: <Shortcut keys={["F2"]} />,
                },
                {
                  title: "Stop generation",
                  inline: true,
                  control: <Shortcut keys={["Esc"]} />,
                },
                {
                  title: "Send a question",
                  inline: true,
                  control: (
                    <Shortcut
                      keys={p.enterToSend ? ["Enter"] : ["Ctrl / ⌘", "Enter"]}
                    />
                  ),
                },
                {
                  title: "Add a new line",
                  inline: true,
                  control: <Shortcut keys={["Shift", "Enter"]} />,
                },
              ],
            },
          ],
    },
    {
      title: "Data and privacy",
      icon: Database,
      group: "Connections and data",
      sections: [
        {
          title: "Data on this device",
          rows: [
            {
              title: "Encrypted vault",
              description: linked
                ? "Manage protection for the connected workspace on your desktop."
                : storageFailed && !vault.enabled
                  ? "Resolve the local storage error before creating a vault."
                  : vault.enabled
                    ? "On · Locks after 15 minutes of inactivity. Locking disconnects paired devices."
                    : "Protect all workspaces, scorecards, chats and recurring reviews with one password on this device.",
              control: linked ? undefined : (
                <VaultControls disabled={!!storageFailed} />
              ),
            },
            {
              title: "Private backup",
              description: vault.enabled
                ? "New backups use your vault password. Review any backup before restoring it."
                : "Download all workspaces or review a saved backup before restoring it.",
              control: (
                <Button
                  size="sm-touch"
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
                state.platform === "linked"
                  ? "Connected workspaces are held in memory on the phone and saved on your desktop."
                  : vault.enabled
                    ? "Workspaces are encrypted on this device. While unlocked, pairing gives your approved phone access to all desktop workspaces."
                    : "Workspaces are saved locally in plain text. Pairing gives your approved phone access to all desktop workspaces.",
            },
            {
              title: "Snap & Plan",
              description:
                "Daykeel reads images on this device and saves only approved purchase details to the plan. Android clears temporary camera photos on the next fresh launch.",
            },
            {
              title: "Exchange rates",
              description:
                "Automatic rates are optional for each account. When you request rates, Frankfurter receives currency pairs and dates. No account names, amounts or statements go to the rate service.",
            },
            {
              title: "Ask Daykeel",
              description:
                "Your provider gets your question, the date, workspace type and up to six recent turns. Charts, links and suggested next steps are computed on this device. You can share an excerpt once or allow cash flow totals until you leave Ask Daykeel. " +
                (linked
                  ? "On a linked phone, conversations are temporary."
                  : vault.enabled
                    ? "History stays in the encrypted vault and is excluded from backups."
                    : "History is saved in plain text on this device outside backups."),
            },
            {
              title: "Layout generation",
              description:
                "Personal sends your question and layout IDs. The samples also send dates and the date lock. The provider receives no ledger rows. Keep sensitive details out of questions.",
              control: (
                <Badge variant="secondary">
                  {state.platform === "offline"
                    ? "Offline"
                    : state.platform === "mobile" &&
                        !Object.keys(state.keys).length
                      ? "Key required"
                      : "Live layouts"}
                </Badge>
              ),
            },
          ],
        },
      ],
    },
  ];
  if (
    window.whatIfDesktop ||
    state.platform === "mobile" ||
    state.platform === "linked"
  )
    categories.splice(1, 0, {
      title: "Devices",
      icon: Smartphone,
      group: "Connections and data",
      sections: [
        {
          title: "Devices",
          keywords: "pair QR phone desktop Wi-Fi connect disconnect",
          rows: [],
          content: <DevicePanel active={state.active} />,
        },
      ],
    });
  return (
    <SettingsPanel
      categories={categories}
      compact={compact}
      initialCategory={initialCategory}
      onClose={onClose}
      canReset={JSON.stringify(p) !== JSON.stringify(defaults)}
      onReset={() => change(defaults)}
    />
  );
}
