# What If

Try a purchase against a dated cash ledger, compare payment schedules and keep a decision that updates when a bill arrives. Personal holds your own entries. Studio and Household contain separate fictional March 2027 examples.

**Independent project.** What If uses MIT-licensed work from T3 Tools Inc. and Thesys Inc. Neither company is affiliated with or endorses this project. See [Sources](#sources) for revisions and licenses.

## Run locally

Use Node 24 or newer and npm.

```sh
npm ci
npm run dev
```

Open [What If](http://127.0.0.1:3000). The composer uses the existing ChatGPT sign-in from the local Codex CLI and defaults to `gpt-6.3-astra`. Sign in under **Settings → Providers** if needed. For a production build run `npm run build` followed by `npm start`.

## Start a personal ledger

1. Choose **Personal ledger** in the sidebar. In **Assumptions**, set the account currency, opening balance before the first entry, and protected reserve. Choose the currency before setting nonzero balances, entering transactions or proposing purchases. This keeps existing amounts in their original units.
2. Choose **Transactions → Add transaction** to record income, expenses, invoices, protected bills or subscriptions. Enter a positive amount and choose the type. Mark completed transactions as **Settled**. For a foreign transaction, enter the actual posted account amount on a settled entry, enter a manual rate in account units per one native unit, or fetch a reference quote.
3. Alternatively choose **Import CSV → Try sample CSV** to inspect the [five sample transactions](public/sample-transactions.csv). Nothing is added until you confirm. The quotes in this example target a USD account. Its $2,780 close includes a subscription. The Studio example begins without that subscription.
4. Try **Payment timing → Two weeks late**. The sample payment moves to March 19 in this scenario. With a zero opening balance and reserve, the March 12 shortfall is $520. Try €472.73 early and compare with €472.72. The draft uses only the invoice amounts and dates. Applying an advance changes the scenario only.
5. **Spending limit** checks a proposed purchase against every posting. **Subscriptions** finds potential monthly renewals and lets you confirm a planned charge or skip it inside one scenario. Neither action contacts a merchant. **Review** compares balances, lists protected bills and offers a separate reporting currency with a manual or fetched quote.
6. **Pin** a decision to see its previous and updated answer after a relevant ledger edit. Switch to **Studio** or **Household** from the workspace menu to return to the original examples.

### Automatic exchange rates

Open **Personal → Assumptions → Exchange rates**. Choose **Fetch rates** for a single lookup or turn on **Automatic rates** for this account. The switch starts off so a local CSV import stays private until you opt in. With the switch on, What If checks missing quotes and refreshes planned estimates when the account is open and a new UTC day begins. It also checks when you reopen the account or add foreign entries. It pauses during edits and layout generation.

The local [rates route](src/app/api/rates/route.ts) requests currency pairs and historical date ranges from [Frankfurter v2](https://frankfurter.dev/). It sends no amounts, descriptions, account IDs, files or credentials. Today's and future entries use the latest available observation. For earlier dates the app looks back up to seven days, never ahead. Check the observation date in the inspector. Reference rates are estimates and can differ from the bank’s rate. Coverage varies by currency and date. A lookup failure keeps existing quotes, flags unavailable entries and offers a retry. A missing conversion blocks the affected forecast.

A posted amount takes precedence over a rate. Otherwise the app converts each amount once, using its own dated quote. Refresh leaves manual rates and existing settled conversions alone. To override a reference, open the entry and edit the quote or supply the actual amount including fees. To resume automatic pricing, clear the override. Changing the reporting rate in Review affects only that display.

### Accounts, transfers and statements

1. Open **Personal → Accounts and transfers** or choose **Manage accounts** from the command palette. Add up to eight accounts in total. Each has its own currency, opening balance, reserve, transactions, decisions and rate preference. Older Personal ledgers open as **Main account**. Select a row or use the account picker beneath the composer to switch. The overview groups settled balances through today by currency. A surplus in one account cannot cover a shortfall in another without a transfer.
2. In **Transfers**, record a planned or settled withdrawal and deposit with their own dates. Enter both amounts for different currencies. Both legs save together. Use **Settle both** when both sides have cleared. If the entries are already in your statements, import them in their respective accounts and use **Match entries**. Confirm the two postings to link them. Same-currency pairs need equal and opposite account amounts. For foreign entries, supply the actual settlement first. Suggestions use a three-day window. Cross-currency suggestions require both entries to be marked as transfers. You can choose other pairs manually. **Unlink** keeps both entries and allows editing them separately. Transfers are excluded from payment timing and subscription detection.
3. In **Reconcile**, enter the statement end date and closing balance. The difference is the statement amount minus the opening balance and settled postings through that date. Review pending entries, mark any that cleared as settled, and correct missing rates. A scenario purchase, a proposed advance or a planned transfer never closes a statement gap. **Mark reconciled** is available only when the difference is zero. It saves a dated check and fixes the covered foreign amounts. A later edit affecting a reconciled statement asks for confirmation and marks it for review. No adjustment is inserted.
4. The **Accounts & statements** decision displays the same balances and statement controls in the generated layout. The model can select these blocks by ID. The app binds all account and statement data locally. Transfers and reconciliation are bookkeeping only. There is no bank connection, money movement or automated fee calculation.

### Try two fictional accounts

In two empty accounts with zero opening balances, import [Checking in USD](public/example-checking-usd.csv) and [Travel in EUR](public/example-travel-eur.csv) separately. Check **Include transfers as unmatched entries** on both previews. Under **Transfers → Match entries**, link the $400 withdrawal on March 10 with the €360 deposit on March 11. For March 31, 2025 the statements close at **$593.25** and **€350**. In Checking, enable automatic rates to price the planned €35 rail pass. Its estimate affects the forecast and leaves the statement unchanged.

### File format and limits

The importer reads up to 500 transactions per account, 64 columns and 1 MiB of CSV or TSV locally. Include headers and map date, description, a signed amount or separate debit and credit columns, and a three-letter currency or default. Choose date order for non-ISO dates. The mapper handles decimal separators, optional kind, status, and per-unit rates. Blank status defaults to planned. Select settled for a historical statement. Possible duplicates start unchecked. Invalid rows are excluded. Transfer labels are excluded by default. Choose **Include transfers as unmatched entries** to import them for matching. Review each row before confirming. A single Undo reverses the import in the same session.

A subscription suggestion needs an explicit settled subscription or two similar settled debits from the same merchant and currency roughly a month apart. The matching tolerances are three days and 10% of price. Confirm the date, amount and rate before adding one planned renewal.

The forecast spans the ledger’s dates. On the same day, settled rows keep input order, then planned debits precede planned receipts. The advance solver tests the day before the first shortfall and verifies the result one native minor unit lower. Past dates describe hypothetical changes. The initial account balance also has to meet the protected reserve.

## Plan and compare

Open **Personal** to use these tools on the selected account. A sample CSV is available under **Import CSV**.

- **Spending analysis** groups expenses by month, category, merchant and original currency. Open a merchant to inspect the charges. Select the category to create an account rule. Each of the 100 available rules matches a full merchant name, ignoring case, surrounding spaces and repeated whitespace. Rules apply to older and future entries without rewriting transactions or reopening a statement.
- **Subscriptions → Add recurring bill** previews the dates and flags similar entries before you save. Choose a protected bill or a skippable subscription. When a monthly schedule begins on the last day of the month, it stays at month-end. Saving adds planned entries in one operation. Use Undo to remove the batch. The renewal calendar supports arrow keys. Suggested renewals show a twelve-month estimate per currency using each latest charge. Only confirmed expenses enter the forecast.
- **Future plans** combines hypothetical changes in one scenario. Compare the resulting cash timeline and daily balances with the original ledger. Clear individual changes or reset the plan. Dated projections can include up to 600 payments per schedule.

| Control | What the forecast assumes |
| --- | --- |
| FX stress | Changes the account value of eligible planned payments in one currency over the chosen interval. Keeps full rate precision until each settlement. |
| Unpaid leave | Pauses eligible planned receipts, including any associated advance. It uses their original dates, as does FX stress. Transfers and settled amounts remain fixed. |
| Hiring | Uses the amount per payday, pay frequency and first payday. Lock the start date and check payment timing to explore a funding gap. |
| Savings | Spreads a total target across monthly contributions. Any extra minor units go into the earliest contributions. |
| Debt | Projects repayment of an existing balance with monthly interest and a final payoff adjustment. Excludes fees and new loan proceeds. |

Try asking “Take unpaid leave from March 1, 2027 through March 31, 2027” or “Repay a $1,234.56 loan at 6.25% APR over 12 months starting 2027-03-05” in a USD account. The model selects the controls. A local parser applies explicit amounts, dates and rates from supported English requests. A partial planning question can open an editor for the missing details. An ambiguous or invalid edit can leave the old plan in place. Check the resulting controls before acting. Use **Settings → General → Draft language** for English, Spanish, French or Tamil payment requests. This setting changes the wording and formatting of the draft only.

### Decision history and approval

Open the decision title menu or use **Ctrl/⌘ K** to find **Decision history**. Save a named version or add a local note. The newest 20 versions per decision persist between sessions, including changes before edits, completed answers and approvals. A continuous drag counts as one edit. Restore previews show both the saved result and the result using the current ledger. Changes tied to missing payments or invalid advances are dropped on restore. The previous scenario is saved first.

Choose **Duplicate scenario**, experiment, then use **Adopt scenario** to review and approve the copy as the original decision's plan. Both decisions remain available. Approval records a separate version on this device and leaves the ledger and bank reconciliations untouched. A changed outcome flags the approved version for review. Resolve missing rates, review changed facts and remove any active FX stress before approving. A local approval records a choice even when the forecast warns of a shortfall. It never executes a payment.

### Templates, summaries and private backups

- Open **Decision templates** from the title menu. A saved template creates a fresh decision using the current workspace’s baseline. Its portable JSON contains a version, a workspace type, registered control names and the selected planning tab when applicable. File import checks the allowed controls and workspace type before showing the preview. Template names, questions, transaction identifiers, notes, dates and amounts stay out of the portable file.
- **Copy summary** previews a verdict and date. Include amounts only if you want to disclose the closing and lowest balances. The app copies text locally. It does not send it.
- **Settings → Data and privacy → Backup and restore** downloads all workspaces, including private transactions, source references, saved scenarios, local notes and templates, in a plain-text JSON file. Keep the file private. App preferences and provider credentials are excluded. Restore accepts a What If backup up to 8 MiB, subject to browser storage capacity. It requires a separate confirmation and replaces all workspaces. Automatic rate refresh is switched off on restored accounts. Use session Undo before switching workspaces or reloading to reverse the replacement.

Notes and approvals are local. This build has no remote collaboration service, user permissions or hosted sharing links.

## Try the sample decision

1. Start in **Studio → Camera purchase**. Buying the ¥180,000 camera on March 8 leaves $3,000 after rent.
2. Drag **Invoice · Mar 5** to March 19. The arrow keys and the invoice date in the inspector also work. **Compare** shows a $300 rent shortfall on March 12 even though both schedules close at $3,000. Select a balance to inspect its arithmetic.
3. Choose **Rent can’t move. Options?** and compare postponing the camera with keeping March 8. Choose **Keep the camera date**. Try the €1,000 split, then try one cent less. The projected low drops to $799.99.
4. Restore the minimum and **Pin** the decision. Switch workspaces or reload. Use **Add bill → Confirm renewal** in Studio. The €200 charge on March 9 invalidates the old proposal. Review the new €1,200 advance and €1,800 remainder before copying the draft.
5. Open **Spending limit** for the maximum price without an advance. Reset Studio from the sample card to restore the original ¥15,000 limit.

Use **Ctrl+B** or **⌘B** to toggle navigation. Drag the rail to resize the sidebar or drag it to the edge to collapse it. Double-click the rail to restore the default width. Open the decision title menu to rename, duplicate or pin a decision. Double-click the title or press **F2** to rename it directly. On a sidebar row, use the ellipsis, right-click or **Shift+F10** for the same actions. Only copies can be discarded. The composer stays docked as you scroll. On narrow screens, open the panels using the header icons or **Assumptions** in the composer.

Press **Ctrl+K** or **⌘K** to search decisions and commands. The **+** menu in the composer also opens the command palette. Hover over the question or tab to its actions to copy it or edit it in the composer. During generation, use **Stop generation** or **Esc** to cancel. The previous view stays open.

In **Cash timeline**, switch between the chart and **Daily balances**. Select a day in the table to inspect its postings. Those balances are end-of-day values. A payment earlier in the day can still cause a breach. The chart legend toggles the original plan and reserve line independently of the underlying reserve check. In **Review**, filter to changes or maximize the desktop inspector. **Esc** restores its previous width.

## Settings and shared UI

Open **Settings** from the sidebar or press **Ctrl+,** or **⌘,**. On a small screen the header also has a settings button. Search with **/**. General controls follow-up suggestions, Enter to send and the reporting currency. Appearance controls the color scheme and decision width. The reset arrow beside a changed preference restores that setting. Restoring all defaults changes only these device preferences. The **Sample data** action has a separate confirmation for resetting a workspace.

In development, open [the component gallery](http://127.0.0.1:3000/ui) on the same port as the app. Try both themes, copy button JSX and change the sample invoice date to see how the chart and daily table respond. The gallery has its own state. The route returns a 404 outside development. See [the component guide](src/shell/README.md) for source paths and patterns to reuse.

## Layout generation and data

Every question and suggestion goes to the selected model. The app validates the returned layout program before displaying it. The initial sample, calculations and direct controls such as date dragging run locally without a model call.

### Choose a provider

Select the model in the composer to search available models and switch directly. For sign-in, keys or loading an API model list, select **Manage providers** or open **Settings → Providers**. Choose a connection and a model, then select **Use model**. The selection persists across reloads. Removing the active API key switches back to Codex.

- **ChatGPT · Codex** uses your local Codex CLI. If needed, choose **Sign in with ChatGPT → Open browser** and complete OAuth. Keep Settings open during sign-in. Codex handles the callback and stores the credentials.
- **Claude Code** and **OpenCode** use the installed CLIs. Choose **Sign in via terminal** on Windows or copy the displayed command. For OpenCode, choose the additional provider in the terminal. When sign-in finishes, return and select **Check status**. If multiple providers have models, choose one under **Connected provider** to narrow the list. OpenCode can retain archived sessions locally.
- **API keys** work with OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral, DeepSeek and xAI. Paste a key and choose a preset, enter an exact model ID or use **Load models** to contact that provider. Choose a chat model supported by your account. **Save key and use model** stores the choice. **Remove key** deletes the saved key after confirmation.

The app uses installed CLIs on the server's PATH. Sign-ins are shared with your terminal. Switching accounts there also changes the account used by What If. Sign-in and generation use separate actions. Sending a question can consume credits or subscription limits.

Settings encrypts API keys and model preferences in `~/.what-if/providers` using a random key held in an HttpOnly cookie for this browser. Clearing that cookie loses access to the encrypted file. Use the same browser and hostname when returning. Keys never enter the workspace or browser local storage. Optionally configure server defaults in `.env.local` using [.env.example](.env.example) and restart Next.js. A saved key overrides the environment for that provider. Environment keys are available when you choose their providers. `OPENAI_MODEL` sets the initial model for the OpenAI API picker. Codex stays the default even when an API key is present.

### Live layouts

The first question requests a full layout. For follow-ups, the backend builds an edit prompt and the parser merges changed statements into the saved layout by name. The server streams provider text as server-sent events. Once the verdict resolves, the app renders complete, allowed sections as they arrive. The composer shows elapsed time and the number of ready sections. These previews are read-only and use the local forecast engine. The timeline, inspector and sidebar share the proposed plan.

Only a complete layout that passes validation on the server and client is saved. The server sends `[DONE]` after validation. Stop, a broken connection, a rejected layout or a change of decision restores the previous view without saving partial results. Editing an assumption or changing providers cancels a pending request.

For ChatGPT sign-in, the installed Codex CLI must support `app-server --listen stdio://` (tested with 0.178.0). Each request starts an ephemeral read-only thread. The app forwards answer text and filters out tool and reasoning events. Claude Code, OpenCode and API providers use their own streaming protocols. Timing depends on the provider. OpenCode can return one complete text part.

In Personal, the model sees the typed question and any previous layout references. It receives no CSV data, merchant names, selected record IDs, rates or balances unless you include them in your prompt. The sample workspaces also send the purchase and invoice dates and the purchase lock. Text you type may contain private information. Ledger amounts, account data and drafts are not attached. Run this app only on your own machine. The dev and start commands bind to loopback. Keep the server private because it can use local CLI sessions and environment keys. It has no public authentication or per-user quotas.

Workspaces, transaction details, source file names and line numbers, scenarios and pins persist in browser local storage in plain text. Use a private browser profile. The raw CSV file is discarded when you close the import dialog. Session Undo resets when you switch workspaces or reload. Decision history, approved versions, category rules, notes and templates persist separately. No payment is executed and no message is sent. Clearing site data removes the saved state.

## Calculation rules

- Each sample has one USD account. Rates are editable assumptions. The sample starts with EUR 1 = USD 1.10 and USD 1 = JPY 150. A missing rate blocks the forecast.
- Native amounts use integer minor units. Each settlement uses rational arithmetic and rounds half up once. Same-day debits precede uncertain receipts. A negative projection shows unmet obligations.
- The solver checks every posting including the opening balance. It searches eligible invoice cents before the main payment, verifies the remaining balance after settlement, and tests one cent less. The sample advance date is March 11.
- The review currency changes displayed totals only. The reserve stays in the account currency. Personal supports 165 currency and fund codes with numeric minor units from the [SIX ISO 4217 List One snapshot](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml) dated 2026-09-17.
- The model assembles a validated set of controls. Explicit purchase amounts, ISO dates and day or week delays are handled locally. Use the controls for other assumptions.

## Checks

```sh
npm test
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

To use installed Chrome, set `PW_CHANNEL=chrome` for the test process instead of installing Chromium. Browser tests use a local server on port 3089 and save the desktop and mobile checkpoints in `test-results/`. The default suite simulates model responses.

The optional [live Codex test](tests/codex-live.spec.ts) uses the existing ChatGPT sign-in and consumes real Codex usage. Set `WHAT_IF_LIVE_CODEX_MODEL` to a model listed in the Codex picker for the test process only, then run `npm run test:e2e -- tests/codex-live.spec.ts`. By default it sends two fictional questions, captures both streams, checks that at least one renders a preview before completion, verifies both saved layouts, and checks that adjusting the split makes no more model calls.

Set `WHAT_IF_LIVE_FULL=1` alongside the model to run the extended checks. This sends six questions in two isolated browser sessions. The first follows the March purchase through invoice dragging, comparison, the spending limit, the split, proof, pinning and renewal. The second combines a March 19 client payment, a locked purchase date and a split in one question. Both verify the streamed layouts before local controls change the layout. The [controlled streaming tests](tests/streaming.spec.ts) cover partial statements, cancellation, failed responses and mobile recovery without sending prompts to a provider.

The [Personal tests](tests/ledger.spec.ts) cover local import, Undo, pinned changes, minimum payments, uncertainty, source privacy and renewal confirmation. Set `WHAT_IF_LIVE_PERSONAL=1` and run `npm run test:e2e -- tests/ledger.spec.ts -g "live Codex"` to send two fictional questions through your local Codex session. Also setting `WHAT_IF_LIVE_FULL=1` enables one additional question at 390px. It checks a combined transaction list and spending limit, then applies the limit locally. The [accessibility tests](tests/ledger-access.spec.ts) check four Personal screens using axe in both themes at desktop and phone widths.

The [version tests](tests/history.spec.ts) cover adoption, stale approvals, restoring against a newer ledger, the generated history block, template privacy and backups. The [planning](tests/planning.spec.ts) and [spending](tests/spending.spec.ts) tests exercise scenario projections, calendars, recurring schedules and per-account categories. The [accessibility checks](tests/planning-access.spec.ts) cover these Personal views at 390px and 1440px in both themes.

The [account tests](tests/accounts.spec.ts) exercise transfers, import matching, reconciliation, cancellation, Undo and reload. They check all three account views with axe at 390px and 1440px in light and dark themes. The [FX tests](tests/automatic-rates.spec.ts) use controlled rates to verify privacy, retry, manual overrides and actual settlements. Set `WHAT_IF_LIVE_RATES=1` to also verify a historical EUR to USD lookup through the local app and the real provider.

For the combined [live account test](tests/accounts.spec.ts), set `WHAT_IF_LIVE_CODEX_MODEL=gpt-6.3-astra`, `WHAT_IF_LIVE_FULL=1` and `WHAT_IF_LIVE_RATES=1` in the test process. Run `npm run test:e2e -- tests/accounts.spec.ts -g "live Codex and FX"`. It uses two real Codex calls and a historical rate lookup. It imports both fictional statements, links the transfer, checks the projected balance against the fetched rate, and validates the streamed account layout and its statement edit. The test also checks that only settled postings reconcile, that the other account stays unchanged, and that switching accounts and reloading need no further requests.

## Sources

The starting package structure, TypeScript config, ignore patterns and Next.js settings were adapted from the Thesys Inc. starter at `068982d3135664386641faab7f2c31feebb1969f`. See [the starter license](LICENSE.starter).

### Layout engine and charts

The app uses a local adaptation of Thesys Inc.’s `lang-core` and `react-lang` 1.3.1. See [runtime sources and changes](vendor/layout/README.md). The [preview parser](src/lib/layout-preview.ts) uses `autoClose` to detect unfinished input and `mergeStatements` to resolve references. The React renderer stays mounted as the stream completes. Developer inspection and automatic script loading are excluded.

The chart and dashboard adaptations are based on Thesys Inc. revision `ddaec487191b83cdc67dfe665b518485098eaeab`. See [the MIT notice](LICENSE.visuals). The step-after curve applies each posting on its own date, preserving ledger order within a day. The reserve line, breach marker and invoice drag handle use the same scales.

| Source within `packages` | What If adaptation |
| --- | --- |
| `react-ui/src/components/Charts` area series, gradients, grid, geometry and legend hooks | [Cash charts](src/visuals/charts) |
| `react-headless/src/stream/adapters` | [Line reader](src/lib/sseLines.ts) and [response handler](src/lib/generate.ts) |
| `react-ui` follow-up item and `libraries/intelligent-ui` slider marks | [Suggestions](src/visuals/FollowUpItem.tsx) and [invoice controls](src/shell/components/ui/slider.tsx) |
| `libraries/dashboard` metrics, segmented controls and delta badges | [Decision controls](src/components/personal.tsx), [subscription totals](src/components/subscriptions.tsx) and [CSV review](src/components/csv-import.tsx) |
| `libraries/dashboard` ranked lists and range calendar | [Spending trends](src/components/spending.tsx) and [renewal calendar](src/visuals/charts/RenewalCalendar.tsx) |
| `libraries/dashboard` status timeline and view switch | [Version timeline](src/components/history.tsx) and [planning controls](src/components/planning.tsx) |

### Workspace shell

The web shell adapts work from T3 Tools Inc. at `0cf50e1d02a3db09b082ab58bdf5799eaae2e98e`. See [the MIT notice](LICENSE.shell). [Shared components](src/shell) use the original paths relative to `apps/web/src` where applicable.

| Source | What If adaptation |
| --- | --- |
| `components/chat/{TimelinePendingApprovalRow,TimelineSystemDivider}.tsx`, `components/SavedViewsMenu.tsx` | [Approval and history](src/components/history.tsx), [templates and backup dialogs](src/components/library.tsx) |
| `components/usage/{UsageShareBar,UsagePage}.tsx`, `components/settings/settingsLayout.tsx`, `components/ui/table.tsx` | [Spending analysis](src/components/spending.tsx), [scheduled renewals](src/components/subscriptions.tsx) and [planning comparisons](src/components/planning.tsx) |
| `components/AppSidebarLayout.tsx`, `components/threadSidebarWidth.ts`, `components/ui/sidebar.tsx`, `components/ui/sidebarState.ts` | Offcanvas provider, rail, drag collapse and edge restore, browser storage, keyboard toggle |
| `components/Sidebar.tsx`, `components/sidebar/SidebarChrome.tsx`, `components/sidebar/SidebarThreadRow.tsx`, `components/ThreadHoverCard.tsx` | [Decision rows](src/shell/components/sidebar/SidebarDecisionRow.tsx) with previews, pin controls, keyboard and context menus |
| `components/WorkspaceBreadcrumb.tsx`, `components/chat/ChatHeader.tsx`, `components/chat/TimelineUserMessageRow.tsx`, `MessageCopyButton.tsx`, `PanelLayoutControls.tsx` | Title actions, question editing and copying, panel toggle and maximize controls |
| `components/chat/ComposerSurface.tsx`, `ComposerControl.tsx`, `CompactComposerControlsMenu.tsx`, `ChatComposer.tsx`, `ComposerControlsBar.tsx`, `ComposerPrimaryActions.tsx`, `ComposerBanner.tsx` | Composer surfaces, question input, generation status, send, stop and retry |
| `components/chat/TimelineWorkGroupRows.tsx`, `TimelineWorkGroupRows.logic.ts`, `index.css`, `components/DiffPanelShell.tsx` | [Live activity row](src/shell/components/chat/LiveActivityRow.tsx), elapsed time, reduced-motion styling and pending chart skeleton |
| `components/CommandPalette.tsx`, `components/ui/{command,autocomplete}.tsx` | [Searchable commands](src/shell/components/CommandPalette.tsx) for decisions, tools, settings and workspaces |
| `components/chat/{ProviderModelPicker,ModelPickerContent,ModelListRow,ProviderInstanceIcon}.tsx`, `components/Icons.tsx`, `components/ui/combobox.tsx` | [Model picker](src/shell/components/chat/ProviderModelPicker.tsx), provider marks and keyboard selection |
| `components/DiffPanel.tsx`, `components/DiffPanelShell.tsx`, `components/RightPanelSheet.tsx`, `components/preview/RightPanelResizeHandle.tsx` | Account comparison and inspector with desktop resizing and mobile overlay |
| `components/ui/{button,dialog,dialog-styles,input,scroll-area,sheet}`, `hooks/{useMediaQuery,useResizeDrag,useResizableWidth,useStableCallback}`, `lib/utils.ts`, `index.css` | Base UI controls, resize logic, class helpers, selected Tailwind styles, both palettes, glass surfaces and layout tokens |
| `components/usage/{UsageProviderChart,UsagePage}.tsx` | [Cash chart](src/shell/components/usage/UsageProviderChart.tsx) with a bounded hover tooltip, accessible daily table, series colors and [cash totals](src/components/timeline.tsx) |
| `components/chat/ComposerPendingUserInputPanel.tsx`, `components/ui/{alert,kbd}.tsx` | [Option rows](src/shell/components/chat/ComposerPendingUserInputPanel.tsx) with numeric shortcuts and current selection, plus the decision status |
| `components/chat/ProposedPlanCard.tsx` | Shared [card](src/shell/components/ui/card.tsx) with title, badge, actions and content slots |
| `components/AppRouteModal.tsx`, `routes/_chat.settings.tsx`, `components/settings/{SettingsGroup,SettingsSidebarNav,SettingsBreadcrumb,settingsLayout}.tsx` | [Settings panel](src/shell/components/settings/SettingsPanel.tsx), responsive navigation, search, grouped sections and rows. Local preferences replace account, router and project scope logic |
| `components/settings/{ProviderInstanceCard,ProviderAuthenticationSection,ProviderModelsSection,ProviderAuthTerminal}.tsx`, `components/chat/ProviderModelPicker.tsx` | [Provider settings](src/shell/components/settings/ProviderSettingsPanel.tsx), account and key controls, searchable models and the composer shortcut |
| `apps/server/src/orchestration-v2/Adapters/{CodexAdapter,ProviderTextDeltaCoalescer,ClaudeAdapter}.ts` | [Codex event handling](src/server/codex-stream.ts) and [Claude text events](src/server/provider-events.ts) reconcile partial and completed messages |
| `packages/shared/src/delimitedPreview.ts` | [Local CSV reader](src/lib/csv.ts) with transaction mapping, validation and duplicate review |
| `components/chat/{ModelPickerContent,ModelListRow}.tsx`, `components/settings/settingsLayout.tsx`, `components/usage/UsagePage.tsx` | [Currency picker](src/components/currency-picker.tsx), [account assumptions](src/components/personal-inspector.tsx), [personal reporting](src/components/personal-report.tsx), metrics and transaction rows |
| `apps/server/src/provider/{CodexCliAuth,ClaudeAuth}.ts` | [Codex login](src/server/codex-login.ts) uses a short-lived app server. [Local CLI support](src/server/cli.ts) uses the installed tools for status, terminal login and layout generation |
| `components/ui` | [Shared controls](src/shell/components/ui) including menu, select, tooltip, popover, preview card, switch, toggle, input groups, alert dialog, badges, tables and empty states. Adapted files carry their source path and revision |

What If supplies the financial engine, scenario controls and record bindings. The web shell omits desktop window controls, the embedded terminal and Git integrations.

Inter is bundled through Fontsource under the SIL Open Font License. Icons come from Lucide. See [package notices](public/licenses).
