# Shared Daykeel components

These components adapt the workspace shell from T3 Tools Inc. at revision 0cf50e1 under the [MIT license](../../LICENSE.shell). The [development gallery](../app/ui/gallery.tsx) is available at `/ui` while running `npm run dev`. It uses the same components and tokens as the decision workspace.

## Choose a pattern

| Need                                     | Import under `@/shell/components/`                                                          | Example                                                                                            |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Cash charts                              | `usage/UsageProviderChart` with [series and grid](../visuals/charts)               | [Cash timeline, actions and invoice drag](../components/timeline.tsx)                              |
| Price preview and review                 | `OfferChart` from `usage/UsageProviderChart`, `chat/ComposerBanner`, `ui/card` | [Counteroffer and renewal review](../components/counteroffer.tsx) |
| Chart controls                           | [ViewSwitch, DefaultLegend and useSeriesVisibility](../visuals/charts), `ui/table` | [Cash timeline](../components/timeline.tsx)                                                        |
| Slider with a mark                       | `ui/slider`                                                                              | [Gallery invoice control](../app/ui/gallery.tsx)                                                   |
| Commands                                 | `CommandPalette`, `ui/command`, `ui/autocomplete`                                        | [Workspace commands](../components/workspace.tsx)                                                  |
| Generation feedback                      | `chat/LiveActivityRow`, `chat/ComposerBanner` and `chat/ComposerSurface`                                         | [Streaming, stop and retry](components/chat/ChatComposer.tsx)                                                 |
| Model selection                          | `chat/ProviderModelPicker`, `chat/ProviderModelIcon`                                     | [Composer](components/chat/ChatComposer.tsx)                                                       |
| Sidebar actions                          | `sidebar/SidebarDecisionRow`                                                             | [Decisions](components/Sidebar.tsx)                                                                |
| Decision options                         | `chat/ComposerPendingUserInputPanel`                                                     | [Compare options](../components/surface.tsx)                                                       |
| Decision result                          | `ui/card`                                                                                | [Timeline and overflow menu](../components/timeline.tsx)                                           |
| Preferences or a group of related values | `settings/settingsLayout`, `settings/SettingsGroup`                                      | [Device settings](../components/settings.tsx) and [compact inspector](../components/inspector.tsx) |
| Primary, secondary or inline actions     | `ui/button` for Button and InlineButton, `ui/action-button` for icons with a tooltip     | [Workspace header](../components/workspace.tsx)                                                    |
| Switching records                        | `ui/choices` for ChoiceMenu, `chat/ComposerControl` for a compact trigger                | [Composer](components/chat/ChatComposer.tsx)                                                       |
| Selecting values                         | `ui/choices` for ChoiceSelect, `ui/select` for custom rows                               | [Inspector dates](../components/inspector.tsx)                                                     |
| Money and exchange rates                 | [NumberField and Input](../components/context.tsx) backed by `ui/input-group`            | [Split editor](../components/surface.tsx)                                                          |
| Counts, flags and exclusive choices      | `ui/number-field`, `ui/switch`, `ui/checkbox`, `ui/toggle-group`, `ui/radio-group`       | [Gallery examples](../app/ui/gallery.tsx)                                                          |
| Confirmations and panels                 | `ui/dialog`, `ui/alert-dialog`, `ui/sheet`, `AppRouteModal`                              | [Discard and reset](../components/workspace.tsx)                                                   |
| Feedback                                 | `ui/alert`, `ui/badge`, `ui/empty`, `ui/skeleton`, `ui/spinner`                          | [Review and empty search](components/settings/SettingsPanel.tsx)                                   |

## Add a decision card

```tsx
import { Card } from "@/shell/components/ui/card";
import { Button } from "@/shell/components/ui/button";

function Schedule({
  summary,
  onReview,
}: {
  summary: string;
  onReview: () => void;
}) {
  return (
    <Card
      title="Payment schedule"
      badge="Plan"
      actions={
        <Button size="xs" variant="outline" onClick={onReview}>
          Review
        </Button>
      }
    >
      <p className="text-sm text-muted-foreground">{summary}</p>
    </Card>
  );
}
```

Keep amounts in the engine and pass verified values through the finance components. For a generated block, register the component and its record ID in [layout-language.ts](../lib/layout-language.ts) and [surface.tsx](../components/surface.tsx). The model selects the layout by ID.

## Keep changes consistent

- Use the semantic colors and geometry in [index.css](index.css). Keep chart geometry and other finance-specific rules in [globals.css](../app/globals.css). Shared controls already handle hover, disabled and focus styles.
- Give each icon action an accessible name. Render menus through the shared trigger and popup so focus returns to the trigger after Escape. Put the tooltip provider around the screen once.
- Add settings categories and rows in [settings.tsx](../components/settings.tsx). Search reads category, section, title and description. Pass `onReset` only for changed rows to expose the reset button. Add stored values with fallbacks in [preferences.ts](../components/preferences.ts).
- For a section with interactive controls, use [ProviderSettingsPanel](components/settings/ProviderSettingsPanel.tsx) and [ProviderAuthenticationSection](components/settings/ProviderAuthenticationSection.tsx) as examples. Keep account credentials in server handlers and pass connection status to the UI. Provider metadata and model presets live in [providers.ts](../lib/providers.ts).
- Test changes in both themes and at 390px and 539px. Run `npm run test:e2e` to exercise menus, sheets, persistence, the gallery and the March scenario.
