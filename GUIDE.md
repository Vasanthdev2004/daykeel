# Daykeel user and developer guide

[Project overview](README.md) · [Try the late invoice](#try-the-late-invoice) · [Setup](#run-locally) · [Platform builds](#install-and-build) · [Provider settings](#choose-a-provider) · [Checks](#checks) · [Credits](#sources)

**Cash flow, day by day.**

What if you finish March with $3,000 and still come up $300 short on rent? Try a photographer’s late invoice, change the client’s offer, then test the camera budget down to the last yen.

![Daykeel sailboat and wordmark](brand/social/link-preview.png)

Open the [brand guide](brand/Daykeel-Guide.pdf) or browse the [logo and artwork files](brand/README.md). The app keeps its previous identifiers so existing What If workspaces, pairing links and backups remain usable. Install an update on the same device or reopen the same browser origin to keep your data.

Try a purchase against a dated cash ledger, compare payment schedules and keep a decision that updates when a bill arrives. Use Personal or create your own workspaces. Studio and Household contain separate fictional March 2027 examples.

Daykeel is [built with OpenUI](#built-with-openui). Its original code is licensed under [Apache 2.0](LICENSE). See [Sources](#sources) for component revisions and third-party licenses.

## Create a workspace

Choose **New workspace** on your first visit to Today. Later, open the workspace menu in the desktop sidebar or tap the workspace name on Today or Decisions on your phone. You can also search for **New workspace** with Ctrl+K or ⌘K.

Name it, choose the currency for your first account and optionally enter an opening balance and a reserve. Both amounts default to zero. Choose **Create workspace** to open Today with a blank ledger. Add a transaction or import a CSV to get started.

Use separate workspaces for a side business and a trip, for example. Each has its own accounts, transactions, decisions and templates. Keep related accounts in one workspace if you need transfers between them. The workspace menu lets you switch between them or rename a workspace you created. Your existing Personal ledger stays available.

Workspace data stays on this device. A backup includes every workspace, and a paired phone can access all workspaces on the connected desktop.

## Try the late invoice

On first launch, choose **Try the late invoice** at the top of Today. On later visits, look below **Ask Daykeel** on Today. The sample has its own fictional Studio ledger. Closing it discards the experiment. In an unchanged local Studio workspace, **Save a copy in Studio** opens the result as a separate decision.

For a single file you can open offline or share with a tester, run the following from the repository root with Node 24 or newer.

```sh
npm ci
npm --prefix site run build:try
```

Open `build/daykeel-try.html` in a browser. No server, account or API key is needed. The [landing page](site/README.md) also serves this file at `/try/`. The [downloadable sample](docs/daykeel-try.zip) contains the same standalone HTML file. To refresh the download after changing the sample, rebuild it and zip `build/daykeel-try.html` as the only file at the root of the archive. **Give feedback** lets a participant copy or download answers locally. See the [in-person test guide](docs/freelancer-test.md) for the tasks and consent wording.

**What OpenUI does.** The offline sample renders preset OpenUI programs with the same component IDs and finance engine as the app. In a connected plan, ask “Client pays 2 weeks late” and then “Keep the camera date.” Watch the controls appear as the model writes each layout. **View layout** shows the program Daykeel rendered. Amounts and the one-yen check are calculated on the device.

## Run locally

Use Node 24 or newer and npm.

```sh
npm ci
npm run dev
```

[package.json](package.json) stops `npm ci` from running the install script of `@openuidev/lang-core`, which would send installation telemetry. npm 11.17 honours this. With an older npm or another package manager, set `OPENUI_TELEMETRY_DISABLED=1` in the environment before installing. See [Built with OpenUI](#built-with-openui).

Open [Daykeel](http://127.0.0.1:3000). The composer uses the existing ChatGPT sign-in from the local Codex CLI and defaults to `gpt-6.3-astra`. Sign in under **Settings → Providers** if needed. For a production build run `npm run build` followed by `npm start`.

## Today

Daykeel opens on **Today**: the open decision as of today, before any question. Today shows:

- **Cash today** and whether your reserve holds. If it breaks, the day it first breaks and the shortfall. The lowest day opens its calculation in the inspector.
- **A board drawn with OpenUI.** The app writes an OpenUI Lang program from what the ledger holds (the lowest and closing balances, the reserve or the shortfall, the balance line, and renewals and spending when there is enough to draw) and renders it with the same component catalog and allowlist as a decision layout. **View layout** shows the program. No model is called.
- **The next 30 days** of bills, invoices and renewals, each with the balance after it. A row opens that day.
- **Fixes and what-if dials** computed on this device, the same as under an Ask Daykeel answer. Each opens the usual proposal card and changes nothing until you choose **Approve change**.
- **Questions to ask.** A chip, or anything typed in the composer, goes to Ask Daykeel.

Choose **Today** in the sidebar or press **Ctrl+K** and search for Today. Selecting a decision opens its plan. To open on the plan instead, turn off **Settings → General → Open on Today**. In the samples, today is 1 March 2027.

### Four ways to test a decision

Open any of these tools on **Today** or search by name with **Ctrl+K**. Each uses the current account and decision. All four run locally without a provider key.

**Stress test** checks a purchase against a late payment. Each square combines one purchase date with one payment date. Stripes mean a posting takes cash below the reserve, even if a payment brings it back up the same day. Tap a square, use the date pickers, or move with the arrow keys. The grid starts with up to 13 purchase dates and up to 15 payment dates. If the first purchase date that covers every tested delay is further out, the grid adds that date. A locked purchase has just one row. Personal needs a proposed purchase and an eligible planned receipt.

Try **Studio → Camera purchase → Today → Stress test**. Buying on March 8 can absorb six days of delay on the March 5 invoice. **Protect against a 14-day delay** selects March 20, when every tested payment date keeps the $800 reserve. **Review Mar 20 → Approve change** moves only the purchase. The expected payment stays on March 5.

**Snap & Plan** reads an image of a receipt or a shopping screenshot. Choose a file, drop an image, use the phone camera or select **Try sample receipt** to run the same scanner on a fictional receipt. Check the name, amount, currency and purchase date. Enter a conversion rate for a foreign price. **Check affordability** adds a draft to the basket in account currency. You can correct uncertain results or enter the details manually.

The scanner uses an English Tesseract.js model bundled with the app. Use a clear image up to 12 MB. Photos stay on the device. The workspace and backups contain approved purchase details, never the source image. Android can keep a temporary camera file in its app directory until the next cold launch.

**Can I buy both?** tests up to six extra purchases alongside the existing plan. In the Studio example the lens and tripod each fit on March 2. Together they leave $750, which is $50 below reserve. **Try these dates** moves the tripod to March 6, after the invoice clears. Lock individual dates to keep them fixed. The search minimizes the number of purchases moved, then the total days of delay, and rechecks every posting. No item moves earlier.

**Review basket → Approve change** saves the whole basket to this decision. It appears on Today, Calendar and Financial replay. It stays separate from transactions and the main purchase. Clear the basket and approve removal to undo it later, or use session Undo. Leaving before approval discards the draft.

**Financial replay** plays the month at 1×, 2× or 4×. Drag the chart or slider, skip to an event, or tap a row to see the closing balance and any dip below reserve. **Inspect** opens the calculation. In Personal, the arrows jump between months with cash movements. Playback never changes a decision.

## Calendar

**Calendar** shows the open decision as a month of days. Each day shows its closing balance and what lands on it, and days below your reserve are tinted red. Select a day to open its calculation in the inspector.

Move the purchase or the next expected payment straight on the month:

- **Drag** the item to another day, or choose it under **Drag or pick up** and then select a day. This works with a keyboard and on a phone.
- Every day it can go to turns **green** where your reserve holds and **red** where it breaks. Point at a day and the whole month redraws for that choice, with its lowest balance and the reserve verdict. **Escape** or **Cancel** puts it back.
- Dropping the purchase opens the usual proposal card. Nothing changes until you choose **Approve change**, and the item then slides to its new day.
- A payment can only move later. That is a stress test: it previews the result, **Keep current plan** closes it and **Try in a copy** opens it as a new decision.

Every position is computed on this device with the same checks as a typed request, the same as the what-if dials, so moving never calls a model. Open it from the sidebar, from **Open the calendar** on Today or with **Ctrl+K**. In Personal, the arrows step through the months the plan covers.

## Ask Daykeel

For a dated spending question, Daykeel keeps the purchases and bills already in the plan. In **Studio → Late payment**, ask “How many extra US dollars can I spend on March 12?” The extra spending limit is **$0** because rent already puts the account below its reserve. Ask “What about March 20?” to change the day. In the sample, “In euros?” or “In yen?” quotes the limit at the current sample rate. If a rate is missing, Daykeel identifies the missing conversion and shows the limit in the account currency.

Choose **Ask Daykeel** in the sidebar or **Ask** beside the open decision. **Plan** returns to the interactive decision. Use the existing provider picker to change models.

Answers are things to click, not paragraphs to read. The model writes one short caption and picks up to three local finance checks. Daykeel then shows:

- **Live charts** of the full plan, chosen for the checks that ran even when the model asks for none: balances for cash flow, a category or merchant split for spending, renewals for subscriptions, account comparisons for accounts. A chart with nothing to compare, such as a single renewal or a single account, gives way to the balance line. Older answers keep a **Show chart** button.
- **Linked rows.** A row with a day, such as the lowest balance or the low at a spending limit, opens that day's calculation in the inspector. A recorded Personal transaction opens in the transaction editor.
- **Next steps** computed on this device, such as **Buy on Mar 20 instead** when a purchase breaks the reserve, **Lower reserve to $300** or **Skip Music renewal · Apr 15**. Each opens the same proposal card as a typed request and changes nothing until you choose **Approve change**. A question about income or payments can also offer a stress test such as **If Client invoice lands Mar 19**. It only previews the result: **Keep current plan** closes it and **Try in a copy** opens the late payment as a new decision.
- **What-if dials** under the latest answer. Drag **Purchase day** or **Purchase amount** and the balance line, the lowest day and the reserve verdict redraw at once. A coloured strip shows which positions keep the reserve, and **Now** marks the plan as it stands. A question about incoming money gets **Payment day** as a stress test. Every position is computed on this device with the same checks as a typed request, so dragging never calls a model and never changes the plan. **Review this change** opens the usual proposal card.
- **Updates in place.** The charts always draw the current plan. When the plan changes after an answer, the answer says so and **Update results** reruns its local checks without a model call.
- **Things to check** after a conversational reply: **Lowest point**, **Where money goes**, **Renewals** and **Room to spend** each ask a fixed question.
- **Open as a plan**, which copies the open decision under your question's name, returns to Plan and asks the layout model for a full interactive screen. Asking again on the same plan reopens that copy. A decision you made yourself is never reused or regenerated.

For a first conversation, import the [fictional project ledger](examples/freelancer/01-project.csv) in Personal and choose **Ask**.

1. Ask “Where is my money going, and when do I run lowest?” Select the **Lease** row to open it in the editor, or the lowest balance to see that day.
2. Ask “What do those costs do to my lowest balance?” Open **Explain results** to review an excerpt and share it once. You can include detailed rows. The preview can contain names, dates, amounts and source filenames.
3. Ask “Add a planned bill for $75 called Hosting on 2027-04-10.” Check the account, date and new forecast. **Approve change** applies the proposal. **Reject** leaves the ledger alone. **Undo** reverses a saved change in the current session.

Ask Daykeel can check cash flow, income, spending, purchase budgets, payments, subscriptions, goals, balances across accounts and potential ledger issues. Ask for a specific month or search for a transaction by name. Results are snapshots. Charts show the current full plan. For exchange-rate research, **Look up rate** checks a public pair and date with Frankfurter, without applying that rate.

Changes are limited to adding one transaction in Personal, changing the reserve or testing a purchase, a payment delay or a skipped renewal. Local checks verify the supplied details against the user's message, including one immediately preceding clarification when needed. Use explicit English instructions, a full calendar date or today, yesterday or tomorrow, and the exact amount. The proposal expires if you change the plan, reload or leave the conversation. Daykeel cannot initiate a payment or cancel a service.

**Reviews** schedules daily, weekly or monthly checks of the saved ledger for cash flow, upcoming bills and subscriptions, or possible issues. Checks run locally when the app is open and catch up when it reopens. They make no provider requests. Opening a review and choosing **Ask Daykeel** starts a new question.

### What Ask Daykeel shares

By default the selected provider receives your message, date, workspace type and up to six recent questions and replies with tool choices. Calculations, charts, row links and next steps run on this device. Detailed results, previous model interpretations, approval receipts and the outcome of a next step stay out of later prompts. Keep private data out of typed questions.

**Sharing permissions → Explain totals automatically** allows one extra model call after eligible questions. This sends cash flow totals, balances, the reserve and dates for the selected period. The permission ends when you leave Ask Daykeel, change providers or reload. Treat model interpretations as suggestions and check the source figures.

Daykeel keeps up to 24 completed turns per account and decision, including local result snapshots. The optional vault encrypts those turns on this device. **Clear conversation** removes them without changing the ledger. Conversation history and local review schedules are outside workspace backups. On a paired phone, conversations are temporary and use the desktop provider. Approved ledger edits sync as usual.

### Voice input

Select the microphone button in the composer and speak. Select the button again to stop, or press **Escape** to cancel. The transcript appears in the composer. Check names, dates and amounts before you send, since a misheard figure changes the answer. To send the transcript right away, turn on **Send after speaking** in **Settings**.

With a keyboard, you can also hold **Space** to talk and release it to transcribe. This works in an empty composer or when no text field or button has focus, and a quick tap still types a space. To turn it off, use **Hold Space to talk** in **Settings**.

The selected provider transcribes the recording. **ChatGPT · Codex** works with the default `gpt-6.3-astra` model. If the selected Codex model doesn't accept audio, Daykeel uses another model from your account that does. API keys for OpenAI, Groq, Mistral, xAI, OpenRouter and Google Gemini also work. With OpenRouter, select one of its transcription models by exact ID. Daykeel never picks one for you. Claude Code, OpenCode, Anthropic and DeepSeek can't transcribe audio. Each transcription is a provider request and can use credits or subscription limits.

Audio goes only to the selected provider for transcription, and that provider's data policy applies. Any temporary copy on this computer is deleted as soon as the request ends. Recordings are never saved in workspaces or backups. A transcript you send is handled like a typed question.

Voice input works in the browser and the Windows desktop app. Phones don't support it yet. The browser asks for microphone access the first time. The desktop app allows the microphone only for its own workspace page and never turns on the camera. On Windows, desktop apps also need microphone access under **Settings → Privacy & security → Microphone**.

## Install and build

Before upgrading, export a backup under **Settings → Data and privacy** and close older tabs. The browser and installed web app now share one editor per browser profile and origin. A second tab waits without loading or writing the ledger. Close the first window and choose **Try again** to open the latest saved version. Web editing requires Web Locks on localhost or HTTPS. A separate browser profile or port has its own data.

All clients run the same decision engine, dashboard renderer and workspace. Each installation and browser origin has its own storage. To move decisions, use **Settings → Data and privacy → Backup and restore**. Restore replaces the destination workspace data. Backups exclude provider credentials. A device with the vault enabled encrypts its new backups.

Run `npm ci` at the repository root before the commands below. The native projects have independent lockfiles.

| Target | Prepare | Build | Result |
| --- | --- | --- | --- |
| Browser and installed web app | Node 24 | `npm run build` then `npm start` | Local production server |
| Windows x64 | `npm --prefix desktop ci` on Windows | `npm run build:windows` | Portable EXE in `desktop/release/` |
| macOS | `npm --prefix desktop ci` on a Mac | `npm run build:mac` | DMG for the build machine’s architecture in `desktop/release/` |
| Android | `npm --prefix mobile ci`, JDK 21 and Android SDK 36 | `npm run build:android` | `mobile/android/app/build/outputs/apk/debug/app-debug.apk` |
| iOS simulator | `npm --prefix mobile ci` on a Mac with Xcode | `npm run build:ios` | `mobile/build/ios/Build/Products/Debug-iphonesimulator/App.app` |

The [manual build workflow](.github/workflows/platform-builds.yml) builds each target on the corresponding OS, including separate Intel and Apple silicon jobs. It retains private build artifacts for seven days and does not publish releases. For distribution, arrange signing and notarization on macOS, an Apple developer team and provisioning for iOS, and a release keystore for Android. The debug APK and simulator bundle are development builds.

### Installed web app

Open the production URL on the same machine in a browser with an install command. Install **Daykeel** from the address bar or browser menu. After the first successful load, the [service worker](public/sw.js) keeps the static workspace, icons and sample CSV available offline. It excludes the signed-in landing page, model responses, account information and API routes from its cache. Reload while disconnected to open the local workspace. After restarting the server on the same port, choose **Reconnect**. Development mode leaves the worker disabled.

### Desktop and mobile

The [desktop app](desktop/README.md) and [phone apps](mobile/README.md) share the same financial engine.

**On a phone** the workspace is laid out for one hand. The sidebar and header buttons become a tab bar along the bottom: **Today**, **Calendar**, a raised **Ask** button, **Plan**, and **Decisions** for the decision list, workspaces, import and settings. Today and Calendar give the composer's room to the content, and Ask and Plan bring it back. The calendar lists the month's items below the grid. The inspector and day calculations open as bottom sheets. On Android a tab gives a short vibration. Each installation starts with its own data. On a standalone phone, open **Connect AI** to add your own API provider. For the desktop’s current ledger and model, pair the two apps.

#### Use the desktop from your phone

Update both apps before pairing. Pairing protocol 5 requires both apps to preserve scorecards and named workspaces on every edit. An incompatible app cannot start a new editing session. Existing workspaces and backup files still open in the updated app.

1. Open Daykeel on your computer and check **Settings → Providers**. Select **ChatGPT · Codex** to use the computer’s existing sign-in. Keep the computer awake and both devices on one trusted private network.
2. On the computer, open **Settings → Devices**, choose the local address that matches your phone’s network and select **Connect phone**. If Windows asks, allow the connection on the private network only.
3. Scan the one-time QR code with the phone camera. If your camera cannot open the app, use **Copy pairing link** and paste it in the native phone app under **Settings → Devices**. Treat the link like a password. It expires after three minutes.
4. Tap **Connect to desktop** on the phone. Check the six digits on both screens and choose **Allow** on the computer within 55 seconds. Deny any unexpected request.

**Access includes every desktop workspace.** One approved phone can read and edit the desktop ledger, switch the active decision, import transactions and use the desktop’s active provider. A question sent from the phone uses that provider’s allowance and may incur charges. Credentials and provider settings stay on the computer. Model output streams to the phone. The saved decision and calculated layout sync back. Appearance, open dialogs and unfinished prompts stay local to each screen.

The phone checks for updates about once a second. Wait for **Saved on desktop** before closing the app. If both devices change the same workspace snapshot, the desktop version wins. A busy desktop editor can also reject a phone edit. Review the latest version before trying again. Restore backups on the computer. Pairing keeps a working copy of the desktop ledger in memory and leaves the phone’s own ledger in place.

Choose **Desktop → Disconnect** on the phone or **Settings → Devices → Stop sharing** on the computer. Pair again after closing or restarting either app, a lost connection or session expiry. A session lasts at most 24 hours and ends after ten minutes without authenticated traffic. If a phone closes unexpectedly, stop sharing on the computer before issuing another invite.

Pairing uses a dedicated HTTPS listener on the selected private IPv4 address. The phone verifies the certificate fingerprint from the link. The desktop app’s own server stays on loopback behind a per-launch secret. Browser and installed web sessions cannot host or join a pairing. Guest networks that isolate devices can block pairing. No public relay or port forwarding is required.

Standalone mobile keys are kept in the iOS Keychain or encrypted with an Android Keystore key. The native interface returns connection status and model responses. The web storage contains model identifiers and the ledger. A mobile export opens the device share sheet. A shared file may remain in the app cache until the next launch. For rate lookups, the native client sends the same currency pair and date parameters as the local server. Calculations, scenario edits and the CSV importer work without an AI provider.

## Compose a dashboard

Open **+ → Compose dashboard** in the composer or search for **Compose dashboard** with **Ctrl+K** or **⌘K**. Pick an example and edit the request, or write your own. Try this in **Studio → Camera purchase**.

> Show closing balance, lowest balance and expenses in a row. Put a spending donut next to a balance area chart. Add a period filter and a form for the purchase price and invoice date.

Then ask “Change only the donut to a treemap.” **View layout** shows the accepted program, including any local chart changes. To switch chart types without a model request, use the menu beside a chart title.

- The model can compose sections, cards, metric rows and responsive grids. The [catalog](src/lib/dashboard-catalog.ts) pairs ten local datasets with compatible views. There are nine metrics, fourteen chart styles and a table. The table supports search for longer lists. Mixed currencies stay separate.
- Period and status filters affect the dashboard. The verdict still checks the whole plan. The sample form supports purchase price, purchase date, invoice date and advance. Personal adds receipt selection, payment timing and skipping renewals in place of the sample invoice date.
- The form previews changes locally. **Apply to scenario** runs the checks again and updates the current scenario. This leaves ledger entries untouched. A saved template carries the layout with anonymous references and no form values.
- The [validator](src/lib/layout-language.ts) permits catalog keys and references only, with a limit of 32 statements and 1,800 characters. It checks nesting, reachability, workspace fields and compatible chart types. A layout can contain one shared filter bar and one scenario form. It cannot supply a financial value, run a query or define an action.

## Start a personal ledger

1. Choose **Switch to Personal** in the sidebar. In **Assumptions**, set the account currency, opening balance before the first entry, and protected reserve. Choose the currency before setting nonzero balances, entering transactions or proposing purchases. This keeps existing amounts in their original units.
2. Choose **Transactions → Add transaction** to record income, expenses, invoices, protected bills or subscriptions. Enter a positive amount and choose the type. Mark completed transactions as **Settled**. For a foreign transaction, enter the actual posted account amount on a settled entry, enter a manual rate in account units per one native unit, or fetch a reference quote.
3. Alternatively choose **Import CSV → Try sample CSV** to inspect the [five sample transactions](public/sample-transactions.csv). Nothing is added until you confirm. The quotes in this example target a USD account. Its $2,780 close includes a subscription. The Studio example begins without that subscription.
4. Try **Payment timing → Two weeks late**. The sample payment moves to March 19 in this scenario. With a zero opening balance and reserve, the March 12 shortfall is $520. Try €472.73 early and compare with €472.72. The draft uses only the invoice amounts and dates. Applying an advance changes the scenario only.
5. **Spending limit** checks a proposed purchase against every posting. **Subscriptions** finds potential monthly renewals and lets you confirm a planned charge or skip it inside one scenario. Neither action contacts a merchant. **Review** compares balances, lists protected bills and offers a separate reporting currency with a manual or fetched quote.
6. **Pin** a decision to see its previous and updated answer after a relevant ledger edit. Switch to **Studio** or **Household** from the workspace menu to return to the original examples.

### Try a client limit

Use the [fictional freelancer cases](examples/freelancer/README.md) in an empty USD account with zero opening balance and reserve.

1. Import [the April project](examples/freelancer/01-project.csv) and ask “What if my client pays 2 weeks late?” Try $400 early and pin the decision.
2. Import [the renewal](examples/freelancer/02-new-renewal.csv). The previous draft disappears. Review the new minimum and try $650 early.
3. Ask “The client can only advance $500. Explain why that does or does not work.” Or set **Client cap** in **Payment timing**. The April 12 lease leaves a $150 gap at the cap. If the renewal is required, stop here. No valid request fits.
4. If the charge can be skipped, choose **Test without renewal**. Try $400 by April 11 with $2,000 due April 19. Trying $399.99 leaves a one-cent gap. **Restore renewal** returns the charge to the plan and hides the smaller draft. No action cancels a subscription or sends a message.

The cap is in the selected payment’s currency and belongs to this decision. It follows that payment across selections, pinning, saves and reloads. Older versions cannot silently relax a newer limit. The editor tests up to eight upcoming planned subscriptions through the payment date and shows up to two individual options that work. Check cancellation terms yourself. The private conditions are shown beside the request and stay out of copied text.

English follow-ups use a local parser. Check the **Client cap** field after asking. If a limit question fails or is ambiguous, the previous plan stays saved and copying pauses in this session until you review the terms. The model receives the typed question and layout references. It cannot create amounts or edit the ledger.

### Automatic exchange rates

Open **Personal → Assumptions → Exchange rates**. Choose **Fetch rates** for a single lookup or turn on **Automatic rates** for this account. The switch starts off so a local CSV import stays private until you opt in. With the switch on, Daykeel checks missing quotes and refreshes planned estimates when the account is open and a new UTC day begins. It also checks when you reopen the account or add foreign entries. It pauses during edits and layout generation.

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

### Decision scorecard

Open **Decision scorecard** from Today, the decision menu or the command palette. On a desktop you can also choose **Scorecard** in the sidebar. Each account has its own scorecard.

1. Choose **Track**. Record your reason, the expected result and a review date. Daykeel freezes the current forecast low, reserve, closing balance and currency. Track a separate copy if you want to compare two choices.
2. Check Today for due reviews. Choose **Review** and record whether you met the goal, what happened and why. Enter the actual low for the same period to see the difference from the forecast. This entry does not change the ledger.
3. Choose **View** to see the original figures and your account of the outcome. **Reopen review** keeps the answers as a draft. The scorecard divides goals met by completed reviews only. With no completed reviews it shows a dash.

### Encrypted vault

1. Go to **Settings → Data and privacy → Set up vault** on the device that owns the ledger. Set and confirm a password of at least 12 characters. Save it in a password manager. Daykeel has no password reset.
2. Choose **Enable encryption**. This moves all workspaces, accounts, scorecards, chats, recurring review schedules and saved reporting rates into one encrypted local record. Existing data stays in plain text until you opt in. A secure context with Web Crypto is required.
3. Choose **Lock now** in Settings or **Lock vault** in the command palette. The vault also locks at startup and after 15 minutes without activity. Locking ends device sharing. Finish forms before locking, since unsaved form fields are discarded. If storage fills up, unlock in the same window and retry the save or export a backup before closing it.
4. **Change password** asks for the current password and re-encrypts the device record. Old backups still require their original passwords. Keep a fresh encrypted backup outside the app before clearing site data or uninstalling.

The app uses Web Crypto with AES-256-GCM, a fresh random 96-bit IV per save and PBKDF2-SHA-256 with 600,000 iterations and a random 16-byte salt per password setup. The key stays in memory while unlocked. Protection applies to saved app data. An unlocked session, a paired phone and your chosen model provider can still access the data you share. Device preferences, provider credentials, previously exported files, copied summaries and portable templates are separate. Use a trusted device and protect older unencrypted backups.

### Templates, summaries and private backups

- Open **Decision templates** from the title menu. A saved template creates a fresh decision using the current workspace’s baseline. Its portable JSON contains a version, a workspace type, registered control names and the selected planning tab when applicable. File import checks the allowed controls and workspace type before showing the preview. Template names, questions, transaction identifiers, notes, dates and amounts stay out of the portable file.
- **Copy summary** previews a verdict and date. Include amounts only if you want to disclose the closing and lowest balances. The app copies text locally. It does not send it.
- **Settings → Data and privacy → Backup and restore** downloads all workspaces, including private transactions, source references, saved scenarios, scorecards, local notes and templates. The JSON file is encrypted when the vault is on and plain text otherwise. Restore accepts up to 8 MiB of decoded backup data, subject to device storage capacity. Choose the file, unlock it with its original password if prompted, then review the contents before confirming replacement of all workspaces. The receiving device’s vault setting determines how the restored data is stored. Restoring clears local conversations and recurring review schedules and switches off automatic rate refresh. Session Undo can recover the previous workspaces before switching or reloading. It cannot recover cleared conversations or schedules.

Notes and approvals are local. This build has no remote collaboration service, user permissions or hosted sharing links.

## Try a counteroffer

Open **Studio → Late payment** and choose **Keep March 8 and split the invoice**. Try the €1,000 split, then enter **900** under **Client cap** and press Enter. Rent clears, but only $690 remains. The €100 difference in the advance leaves a $110 gap against the reserve.

1. Select **Find a cheaper camera**. The budget keeps the invoice split and the purchase date in place. At the sample rates, the card previews a ¥163,500 camera and an $800 low on March 12. **Show timeline** jumps to the current plan, which keeps the original purchase until you choose a price.
2. Choose **Use ¥163,500**, then **Try ¥1 more**. The March 12 balance drops from $800 to $799.99. Undo the yen. **Check a price** also lets you try a real quote. At ¥162,000 you retain $810 and the €900 request still works.
3. **Pin** the plan and use **Add bill → Confirm renewal**. The card marks the March 9 renewal and shows the $580 low at the previous price. **Review and use ¥130,500** applies the revised limit. **Keep current price** leaves the old price in place. The draft returns only after review and only for a plan that protects the reserve. It includes the €900 and €2,100 payment terms. The purchase and account details remain private.

The [visual checks](tests/decision-visual.spec.ts) run this path in both themes at four viewport sizes. They check keyboard navigation, the price and low point, chart labels, draft visibility and renewal review. Run `npm run test:e2e -- tests/decision-visual.spec.ts` to capture each step under `test-results/`.

To generate the change through a model, ask “My client pays on March 19. Keep the camera date and show me an invoice split and a draft.” Try the split, then ask “They can only do €900. I can change cameras. What’s my budget?” A generated counteroffer selects a linked editor by ID. The local forecast verifies both the ceiling and the next minor unit. Editing the offer or testing a price needs no more model calls.

In **Personal → Spending limit**, enter a purchase date and price. **Check payment timing** opens the same decision. Select the planned receipt and choose **Adjust purchase budget** when a minimum advance is available. The offer uses the receipt currency and the purchase uses the account currency. Only add a proposed purchase if the ledger does not already include it. The examples assume the displayed rates and exclude fees.

The [counteroffer tests](tests/counter.spec.ts) cover the local workflow, keyboard controls, accessibility and a simulated incremental response. For two real model requests, set `WHAT_IF_LIVE_CODEX_MODEL=gpt-6.3-astra` and `WHAT_IF_LIVE_COUNTER=1` for the test process and run `npm run test:e2e -- tests/codex-live.spec.ts -g "live counteroffer"`. The test uses the signed-in CLI and writes validated programs and render timings to the test output folder.

## Fix a shortfall directly on the chart

In **Studio → Camera purchase**, drag the invoice to March 19. Select the red **Mar 12 · −$300** label or the point below it. A phone opens a sheet below the chart. A desktop opens the same controls beside the point and shows the day’s calculation in the inspector.

Rent leaves the account $300 overdrawn, so protecting the $800 reserve takes $1,100. Move the advance slider or choose **Use €1,000 minimum**. At the sample exchange rate, that advance brings the balance to $800. Choose **Draft client message** for the request for €1,000 by March 11 and €2,000 on March 19. You can edit the advance again or copy the text. Nothing is sent.

Selecting the point leaves the plan untouched. Each advance edit updates the current scenario locally, and a slider drag takes one undo step. A different rate or client cap changes the result. If the first shortfall comes before the advance, the panel explains why it cannot help. On a phone, swipe the handle up or tap it to expand the calculation.

## Try the sample decision

1. Start in **Studio → Camera purchase**. Buying the ¥180,000 camera on March 8 leaves $3,000 after rent.
2. Drag **Invoice · Mar 5** to March 19. The arrow keys and the invoice date in the inspector also work. **Compare** shows a $300 rent shortfall on March 12 even though both schedules close at $3,000. Select a balance to inspect its arithmetic.
3. Choose **Rent can’t move. Options?** and compare postponing the camera with keeping March 8. Choose **Keep the camera date**. Try the €1,000 split, then try one cent less. The projected low drops to $799.99.
4. Restore the minimum and **Pin** the decision. Switch workspaces or reload. Use **Add bill → Confirm renewal** in Studio. The €200 charge on March 9 invalidates the old proposal. Review the new €1,200 advance and €1,800 remainder before copying the draft.
5. Open **Spending limit** for the maximum price without an advance. Reset Studio from the sample card to restore the original ¥15,000 limit.

Use **Ctrl+B** or **⌘B** to toggle navigation. Drag the rail to resize the sidebar or drag it to the edge to collapse it. Double-click the rail to restore the default width. Open the decision title menu to rename, duplicate or pin a decision. Double-click the title or press **F2** to rename it directly. On a sidebar row, use the ellipsis, right-click or **Shift+F10** for the same actions. Only copies can be discarded. The composer stays docked as you scroll. On narrow screens, open the panels using the header icons or **Assumptions** in the composer.

Press **Ctrl+K** or **⌘K** to search decisions and commands. The **+** menu in the composer also opens the command palette. Hover over the question or tab to its actions to copy it or edit it in the composer. During generation, use **Stop generation** or **Esc** to cancel. The previous view stays open.

In **Cash timeline**, switch between the chart and **Daily balances**. Select a day in the table to inspect its postings. Those balances are end-of-day values. A payment earlier in the day can still cause a breach. The chart legend toggles the original plan and reserve line independently of the underlying reserve check. In **Review**, filter to changes or maximize the desktop inspector. **Esc** restores its previous width.

The phone composer grows as you type and narrows the suggested questions to matching prompts. Open **+** for actions and return to the same cursor position. The system’s reduced motion setting disables rolling amounts and dashboard transitions. Long amounts keep the ledger’s formatted text at all times.

## Settings and shared UI

Open **Settings** from the sidebar or press **Ctrl+,** or **⌘,**. On a small screen the header also has a settings button. Search with **/**. General controls follow-up suggestions, Enter to send and the reporting currency. Appearance controls the color scheme and decision width. The reset arrow beside a changed preference restores that setting. Restoring all defaults changes only these device preferences. The **Sample data** action has a separate confirmation for resetting a workspace.

In development, open [the component gallery](http://127.0.0.1:3000/ui) on the same port as the app. Try both themes, copy button JSX and change the sample invoice date to see how the chart and daily table respond. The gallery has its own state. The route returns a 404 outside development. See [the component guide](src/shell/README.md) for source paths and patterns to reuse.

## Layout generation and data

In Plan, questions and suggestions go to the selected model for layout generation. The app validates the returned layout program before displaying it. See [Built with OpenUI](#built-with-openui) for the runtime. The initial sample, calculations and direct controls such as date dragging run locally without a model call. Ask Daykeel uses a [separate conversation protocol](src/lib/agent-protocol.ts) with [local read tools](src/lib/agent-queries.ts), [local charts and next steps](src/lib/agent-answers.ts) and [approval checks](src/lib/agent-actions.ts).

### Choose a provider

Select the model in the composer to search available models and switch directly. For sign-in, keys or loading an API model list, select **Manage providers** or open **Settings → Providers**. Choose a connection and a model, then select **Use model**. The selection persists across reloads. Removing the active API key switches back to Codex.

- **ChatGPT · Codex** uses your local Codex CLI. If needed, choose **Sign in with ChatGPT → Open browser** and complete OAuth. Keep Settings open during sign-in. Codex handles the callback and stores the credentials.
- **Claude Code** and **OpenCode** use the installed CLIs. Choose **Sign in via terminal** on Windows or copy the displayed command. For OpenCode, choose the additional provider in the terminal. When sign-in finishes, return and select **Check status**. If multiple providers have models, choose one under **Connected provider** to narrow the list. OpenCode can retain archived sessions locally. Daykeel asks Claude Code for its model list at most once a day while the server runs. The CLI contacts Anthropic with your Claude sign-in but sends no prompt. OpenCode contacts its connected providers when it lists models.
- **API keys** work with OpenAI, Anthropic, Google Gemini, OpenRouter, Groq, Mistral, DeepSeek and xAI. Paste a key and choose a preset, enter an exact model ID or use **Load models** to contact that provider. Choose a chat model supported by your account. **Save key and use model** stores the choice. **Remove key** deletes the saved key after confirmation.

The app uses installed CLIs on the server's PATH. Sign-ins are shared with your terminal. Switching accounts there also changes the account used by Daykeel. Sign-in and generation use separate actions. Sending a question can consume credits or subscription limits.

Settings encrypts API keys and model preferences in `~/.what-if/providers` using a random key held in an HttpOnly cookie for this browser. Clearing that cookie loses access to the encrypted file. Use the same browser and hostname when returning. Keys never enter the workspace or browser local storage. Optionally configure server defaults in `.env.local` using [.env.example](.env.example) and restart Next.js. A saved key overrides the environment for that provider. Environment keys are available when you choose their providers. `OPENAI_MODEL` sets the initial model for the OpenAI API picker. Codex stays the default even when an API key is present.

### Live layouts

The first question requests a full layout. For follow-ups, the backend builds an edit prompt and the parser merges changed statements into the saved layout by name. The server streams provider text as server-sent events. Once the verdict resolves, the app renders complete, allowed sections as they arrive. The composer shows elapsed time and the number of ready sections. These previews are read-only and use the local forecast engine. The timeline, inspector and sidebar share the proposed plan.

Only a complete layout that passes validation on the server and client is saved. The server sends `[DONE]` after validation. Stop, a broken connection, a rejected layout or a change of decision restores the previous view without saving partial results. Editing an assumption or changing providers cancels a pending request.

For ChatGPT sign-in, the installed Codex CLI must support `app-server --listen stdio://` (tested with 0.178.0). Each request starts an ephemeral read-only thread. The app forwards answer text and filters out tool and reasoning events. Claude Code, OpenCode and API providers use their own streaming protocols. Timing depends on the provider. OpenCode can return one complete text part.

In Personal, the model sees the typed question and any previous layout references. It receives no CSV data, merchant names, selected record IDs, rates or balances unless you include them in your prompt. The sample workspaces also send the purchase and invoice dates and the purchase lock. Text you type may contain private information. Ledger amounts, account data and drafts are not attached. Run this app only on your own machine. The dev and start commands bind to loopback. Keep the server private because it can use local CLI sessions and environment keys. It has no public authentication or per-user quotas.

Workspaces, transaction details, source file names and line numbers, scenarios and pins persist in browser local storage. Use a private browser profile and enable the [encrypted vault](#encrypted-vault) to protect them at rest. The raw CSV file is discarded when you close the import dialog. Session Undo resets when you switch workspaces or reload. Decision history, approved versions, category rules, notes and templates persist across reloads. No payment is executed and no message is sent. Clearing site data removes the saved state.

## Calculation rules

- Each sample has one USD account. Rates are editable assumptions. The sample starts with EUR 1 = USD 1.10 and USD 1 = JPY 150. A missing rate blocks the forecast.
- Native amounts use integer minor units. Each settlement uses rational arithmetic and rounds half up once. Same-day debits precede uncertain receipts. A negative projection shows unmet obligations.
- The solver checks every posting including the opening balance. It searches eligible invoice cents before the main payment, verifies the remaining balance after settlement, and tests one cent less. The sample advance date is March 11.
- The review currency changes displayed totals only. The reserve stays in the account currency. Personal supports 165 currency and fund codes with numeric minor units from the [SIX ISO 4217 List One snapshot](https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml) dated 2026-09-17.
- The model assembles a validated set of controls. Explicit purchase amounts, ISO dates and day or week delays are handled locally. Use the controls for other assumptions.

## Checks

Run `npm run test:e2e -- tests/agent.spec.ts tests/ask-daykeel.spec.ts` for conversation history, sharing permissions, incomplete streams, follow-ups, approvals, reviews, default charts, linked rows, next steps, **Open as a plan** and mobile access. Set `DAYKEEL_LIVE_AGENT=1` to include the live Codex test. It makes four provider requests with fictional data, including a second request to interpret the local cash flow totals.

```sh
npm test
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

To use installed Chrome, set `PW_CHANNEL=chrome` for the test process instead of installing Chromium. Browser tests use a local server on port 3089 and save the desktop and mobile checkpoints in `test-results/`. The default suite simulates model responses.

The [dashboard checks](tests/composition.spec.ts) exercise nested rendering, filters, keyboard controls, retries, saved chart edits and axe at 390px and 1440px. The [Personal checks](tests/dashboard-personal.spec.ts) cover mixed currencies, missing rates and scenario isolation. For two real Codex requests on the fictional Studio ledger, run the [live creation and edit check](tests/composition-live.spec.ts) from PowerShell.

```powershell
$env:WHAT_IF_LIVE_DASHBOARD = "1"
npx playwright test tests/composition-live.spec.ts
Remove-Item Env:WHAT_IF_LIVE_DASHBOARD
```

Run `npm run test:e2e -- tests/freelancer.spec.ts tests/ledger-editor.spec.ts` for the April and May cases, failed-request recovery and tab handover. Set `DAYKEEL_LIVE_FREELANCER=1` for the test process to run both cases against the existing Codex sign-in. This makes four live requests using fictional prompts.

The optional [live Codex test](tests/codex-live.spec.ts) uses the existing ChatGPT sign-in and consumes real Codex usage. Set `WHAT_IF_LIVE_CODEX_MODEL` to a model listed in the Codex picker for the test process only, then run `npm run test:e2e -- tests/codex-live.spec.ts`. By default it sends two fictional questions, captures both streams, checks that at least one renders a preview before completion, verifies both saved layouts, and checks that adjusting the split makes no more model calls.

Set `WHAT_IF_LIVE_FULL=1` alongside the model to run the extended checks. This sends six questions in two isolated browser sessions. The first follows the March purchase through invoice dragging, comparison, the spending limit, the split, proof, pinning and renewal. The second combines a March 19 client payment, a locked purchase date and a split in one question. Both verify the streamed layouts before local controls change the layout. The [controlled streaming tests](tests/streaming.spec.ts) cover partial statements, cancellation, failed responses and mobile recovery without sending prompts to a provider.

The [Personal tests](tests/ledger.spec.ts) cover local import, Undo, pinned changes, minimum payments, uncertainty, source privacy and renewal confirmation. Set `WHAT_IF_LIVE_PERSONAL=1` and run `npm run test:e2e -- tests/ledger.spec.ts -g "live Codex"` to send two fictional questions through your local Codex session. Also setting `WHAT_IF_LIVE_FULL=1` enables one additional question at 390px. It checks a combined transaction list and spending limit, then applies the limit locally. The [accessibility tests](tests/ledger-access.spec.ts) check four Personal screens using axe in both themes at desktop and phone widths.

The [version tests](tests/history.spec.ts) cover adoption, stale approvals, restoring against a newer ledger, the generated history block, template privacy and backups. The [planning](tests/planning.spec.ts) and [spending](tests/spending.spec.ts) tests exercise scenario projections, calendars, recurring schedules and per-account categories. The [accessibility checks](tests/planning-access.spec.ts) cover these Personal views at 390px and 1440px in both themes.

The [account tests](tests/accounts.spec.ts) exercise transfers, import matching, reconciliation, cancellation, Undo and reload. They check all three account views with axe at 390px and 1440px in light and dark themes. The [FX tests](tests/automatic-rates.spec.ts) use controlled rates to verify privacy, retry, manual overrides and actual settlements. Set `WHAT_IF_LIVE_RATES=1` to also verify a historical EUR to USD lookup through the local app and the real provider.

For the combined [live account test](tests/accounts.spec.ts), set `WHAT_IF_LIVE_CODEX_MODEL=gpt-6.3-astra`, `WHAT_IF_LIVE_FULL=1` and `WHAT_IF_LIVE_RATES=1` in the test process. Run `npm run test:e2e -- tests/accounts.spec.ts -g "live Codex and FX"`. It uses two real Codex calls and a historical rate lookup. It imports both fictional statements, links the transfer, checks the projected balance against the fetched rate, and validates the streamed account layout and its statement edit. The test also checks that only settled postings reconcile, that the other account stays unchanged, and that switching accounts and reloading need no further requests.

## Built with OpenUI

Daykeel renders every decision view with the official OpenUI packages, pinned to exact versions in [package.json](package.json):

| Package | Version | Used for |
| --- | --- | --- |
| `@openuidev/react-lang` | 1.3.1 | `Renderer`, `createLibrary` and `defineComponent` for the [decision controls](src/components/surface.tsx) and [dashboard components](src/components/dashboard.tsx) |
| `@openuidev/lang-core` | 1.3.1 | `tokenize`, `parseExpression`, `autoClose` and `mergeStatements` in the [validator](src/lib/layout-language.ts), [catalog](src/lib/dashboard-catalog.ts) and [preview parser](src/lib/layout-preview.ts) |

`react-lang` also installs `@openuidev/observability` 0.0.4, an in-page event bus, and `@openuidev/devtools` 0.3.2, the development inspector.

1. The selected model writes an OpenUI Lang program from Daykeel’s registered components, catalog keys and references to other statements. The program carries no amounts, labels or data.
2. Daykeel checks the program against its own component and record allowlist before anything is shown. While the response streams, the [preview parser](src/lib/layout-preview.ts) passes on only complete statements that pass the check. Follow-up edits merge into the saved program with `mergeStatements`. The server and the client both validate the complete program before it is saved. Queries, mutations, `$state`, actions, built-in functions and expressions fail the check.
3. The official `Renderer` displays the checked program as it streams and stays mounted when the stream completes. Components read their figures from the local forecast engine, not from the program. Daykeel sets no `onAction` or `toolProvider`.

In development, `react-lang` normally mounts the OpenUI inspector, which loads its code from `cdn.jsdelivr.net`. [src/lib/openui.ts](src/lib/openui.ts) sets the package's opt-out flag before the runtime loads. ESLint rules in `src` and `tests` require static and dynamic imports of `react-lang` to go through that module and reject any import of `@openuidev/devtools`. With the inspector off, OpenUI makes no requests from the browser. Production builds leave the inspector out.

`lang-core` has an install script that sends pseudonymous installation telemetry to PostHog. Daykeel denies that script under `allowScripts` in [package.json](package.json), so npm 11.17 skips it during `npm install` and `npm ci`. Older npm releases and other package managers may ignore that field. With them, set `OPENUI_TELEMETRY_DISABLED=1` before installing. Its runtime telemetry is opt-in and not enabled by Daykeel. All four packages are MIT licensed by Thesys Inc. See the [lang-core](public/licenses/lang-core.txt), [react-lang](public/licenses/react-lang.txt) and [observability](public/licenses/observability.txt) notices.

## Sources

The [project notice](NOTICE) covers Daykeel’s original work. Source comments that cite a file such as `LICENSE.shell` refer to the [third-party notices](third-party). Each adapted component retains its upstream terms.

The starting package structure, TypeScript config, ignore patterns and Next.js settings were adapted from the Thesys Inc. starter at `068982d3135664386641faab7f2c31feebb1969f`. See [the starter license](third-party/LICENSE.starter).

### Cash details, summaries and composer

| Source | Adaptation |
| --- | --- |
| [Base UI drawer](https://github.com/mui/base-ui/tree/v1.9.0/docs/src/app/%28docs%29/react/components/drawer/demos/snap-points) at v1.9.0 | [Two-position sheet](src/shell/components/ui/snap-drawer.tsx) for cash details and the phone inspector |
| [NumberFlow](https://github.com/barvian/number-flow) with `@number-flow/react` 0.6.2 | [Amount transitions](src/components/animated-amount.tsx) preserve the exact text for accessibility and use decimal strings for display |
| [Motion Primitives](https://github.com/ibelick/motion-primitives/tree/120f64f6ca60348e251f929e9c81f11ccbe45eda/components/core) at `120f64f` | [Action menu](src/shell/components/chat/MorphingActions.tsx) and [dashboard transitions](src/components/layout-transition.tsx) keyed by statement |
| [Prompt Kit](https://github.com/ibelick/prompt-kit/tree/5a9496635cc0e1bf7679fe2a9e35d9b36b99c08a/components/prompt-kit) at `5a94966` | [Growing composer and suggestions](src/shell/components/chat/PromptInput.tsx) |
| [Tremor](https://github.com/tremorlabs/tremor/tree/ca4d588f47820ff3d514d37fa4ee08a4222dec11/src/components) at `ca4d588` | ProgressBar and BarList adapted for [reserve coverage](src/visuals/charts/FundingBar.tsx) and [spending](src/components/spending.tsx) |

See the [interaction notices](third-party/LICENSE.interactions), [composer notices](third-party/LICENSE.composer) and [summary notices](third-party/LICENSE.summaries). The [cash detail tests](tests/cash-detail.spec.ts) exercise desktop and touch controls, exchange rates, same-day payment order, undo, draft privacy and keyboard focus.

### Charts and layout components

The chart and dashboard adaptations are based on Thesys Inc. revision `ddaec487191b83cdc67dfe665b518485098eaeab`. See [the MIT notice](third-party/LICENSE.visuals). The step-after curve applies each posting on its own date, preserving ledger order within a day. The reserve line, breach marker and invoice drag handle use the same scales.

| Source within `packages` | Daykeel adaptation |
| --- | --- |
| `react-ui/src/components/Charts` area series, gradients, grid, geometry and legend hooks | [Cash charts](src/visuals/charts) |
| `libraries/dashboard/src/components/structure/{Dashboard,Section,Row,Card}`, `filters/FilterBar`, `metrics/Kpis` | [Registered layout components, shared filters and metrics](src/components/dashboard.tsx) |
| `libraries/intelligent-ui/src/components/{Form,Field}` | [Scenario form](src/components/dashboard-form.tsx) with [locally validated changes](src/lib/dashboard-form.ts) |
| `libraries/dashboard/src/components` composition charts, comparison bars, Dumbbell, Funnel, Scatter, Table, legend, textures and states | [Dashboard charts and tables](src/visuals/dashboard) |
| `react-ui/src/components/Charts` area, crosshair, calendar heatmap, pie, radial and radar parts and polar geometry | [Trends](src/visuals/dashboard/Trend.tsx), [heatmap](src/visuals/dashboard/Heatmap.tsx) and [spending shares](src/visuals/dashboard/Composition.tsx) |
| `react-headless/src/stream/adapters` | [Line reader](src/lib/sseLines.ts) and [response handler](src/lib/generate.ts) |
| `react-ui` follow-up item and `libraries/intelligent-ui` slider marks | [Suggestions](src/visuals/FollowUpItem.tsx) and [invoice controls](src/shell/components/ui/slider.tsx) |
| `libraries/dashboard` metrics, segmented controls and delta badges | [Decision controls](src/components/personal.tsx), [subscription totals](src/components/subscriptions.tsx) and [CSV review](src/components/csv-import.tsx) |
| `libraries/dashboard` shared ranked lists, SortToggle, DeltaBadge and range calendar | [Spending trends](src/components/spending.tsx) and [renewal calendar](src/visuals/charts/RenewalCalendar.tsx) |
| `libraries/dashboard/src/components/comparison/Dumbbell` and `shared/DeltaBadge` | [Balance comparison](src/visuals/charts/BalanceComparison.tsx) for the planning editor and review panel. The closing balance and low point share a scale. |
| `libraries/dashboard/src/components/metrics/Kpis/{Kpis,CompactKpi}.tsx`, `tables/Table` and `shared/ViewSwitch` | [Compact totals](src/visuals/charts/Kpis.tsx), [transaction lists](src/components/transactions.tsx) and [CSV preview](src/components/csv-import.tsx) |
| `libraries/dashboard/src/components/metrics/{Goal,Stat,Kpis}` and `shared/Sparkline` | [Offer, target gap and projected balances](src/components/counteroffer.tsx), [compact forecast](src/shell/components/usage/UsageProviderChart.tsx) and [interactive goal track](src/shell/components/ui/slider.tsx) |
| `libraries/dashboard` status timeline and view switch | [Version timeline](src/components/history.tsx) and [planning controls](src/components/planning.tsx) |

### Platform adaptations

The [device settings](src/components/devices.tsx) and [invitation reader](src/lib/companion.ts) adapt `apps/web/src/components/settings/AuthorizedClientsSettings.tsx`, `ui/qr-code.tsx` and `apps/mobile/src/features/connection/pairing.ts` at `0cf50e1`. The QR code is generated locally with `qrcode.react`. The desktop and phone use a private pairing protocol specific to Daykeel.

The install metadata and desktop window adapt files at revision `0cf50e1`, including `apps/web/index.html`, `apps/web/public/manifest.webmanifest`, `apps/desktop/src/window/{DesktopWindow,RemoteRequestHeaders}.ts` and `apps/mobile/src/components/ui/{SecretTextInput,SecretRevealButton}.tsx`. See the [shell license](third-party/LICENSE.shell), [desktop launcher](desktop/main.cjs) and [provider controls](src/shell/components/settings/ProviderAuthenticationSection.tsx). Mobile uses the same OpenUI runtime, dashboard and charts described above. The [device transport](src/lib/device.ts) forwards streamed bytes to the same preview parser and validates the result before a decision can be saved.

### Workspace shell

The web shell adapts components from revision `0cf50e1d02a3db09b082ab58bdf5799eaae2e98e`. See [the MIT notice](third-party/LICENSE.shell). [Shared components](src/shell) use the original paths relative to `apps/web/src` where applicable.

| Source | Daykeel adaptation |
| --- | --- |
| `components/chat/{TimelinePendingApprovalRow,TimelineSystemDivider}.tsx`, `components/usage/UsageShareBar.tsx`, `components/SavedViewsMenu.tsx` and `components/settings/ThemeImportDialog.tsx` | [Approval and history](src/components/history.tsx), [templates and backup dialogs](src/components/library.tsx) with a shared JSON drop target |
| `components/settings/{ThemeWireframe,ThemeSettings,KeybindingsSettings}.tsx` and `settingsSectionNavigation.ts` | [Theme previews](src/shell/components/settings/ThemeWireframe.tsx), [shortcuts](src/components/settings.tsx) and [section navigation](src/shell/components/settings/settingsSectionNavigation.ts) |
| `components/usage/{UsagePage,UsagePriceOverrides}.tsx`, `components/settings/SettingsGroup.tsx` and `components/ui/table.tsx` | [Account and statement comparisons](src/components/accounts.tsx), [transfer editor](src/components/transfers.tsx), [compact totals](src/visuals/charts/Kpis.tsx) and [ledger](src/components/personal.tsx) |
| `components/usage/{UsageShareBar,UsagePage}.tsx`, `components/settings/settingsLayout.tsx`, `components/ui/table.tsx` | [Spending analysis](src/components/spending.tsx), [scheduled renewals](src/components/subscriptions.tsx) and [planning comparisons](src/components/planning.tsx) |
| `components/AppSidebarLayout.tsx`, `components/threadSidebarWidth.ts`, `components/ui/sidebar.tsx`, `components/ui/sidebarState.ts` | Offcanvas provider, rail, drag collapse and edge restore, browser storage, keyboard toggle |
| `components/Sidebar.tsx`, `components/sidebar/SidebarChrome.tsx`, `components/sidebar/SidebarThreadRow.tsx`, `components/ThreadHoverCard.tsx` | [Decision rows](src/shell/components/sidebar/SidebarDecisionRow.tsx) with previews, pin controls, keyboard and context menus |
| `components/WorkspaceBreadcrumb.tsx`, `components/chat/ChatHeader.tsx`, `components/chat/TimelineUserMessageRow.tsx`, `MessageCopyButton.tsx`, `PanelLayoutControls.tsx` | Title actions, question editing and copying, panel toggle and maximize controls |
| `components/chat/ComposerSurface.tsx`, `ComposerControl.tsx`, `CompactComposerControlsMenu.tsx`, `ChatComposer.tsx`, `ComposerControlsBar.tsx`, `ComposerPrimaryActions.tsx`, `ComposerBanner.tsx` | Composer surfaces, question input, generation status, send, stop and retry |
| `components/chat/TimelineWorkGroupRows.tsx`, `TimelineWorkGroupRows.logic.ts`, `index.css`, `components/DiffPanelShell.tsx` | [Live activity row](src/shell/components/chat/LiveActivityRow.tsx), elapsed time, reduced-motion styling and pending chart skeleton |
| `components/SavedViewsMenu.tsx`, `chat/{ProposedPlanCard,ComposerPendingApprovalActions}.tsx`, `ui/{dialog,menu,textarea,table,button}` and `usage/UsageProviderChart.tsx` | [Dashboard composer](src/components/compose-dashboard.tsx), [layout and chart menus](src/components/dashboard.tsx), [form actions](src/components/dashboard-form.tsx) and [chart interactions](src/visuals/dashboard) |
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

The [voice input button](src/shell/components/chat/ComposerSpeechButton.tsx) and [recording status](src/shell/components/chat/VoiceInputPill.tsx) adapt `apps/web/src/components/chat/{ComposerSpeechButton,VoiceInputPill,VoiceInputErrorPill}.tsx` at `c4905e1895575e0fe27a7509037785843493546a`. The [audio container checks](src/lib/voice.ts) follow `apps/server/src/provider/CodexAudio.ts` at the same revision. See [the MIT notice](third-party/LICENSE.shell).

Daykeel supplies the financial engine, scenario controls and record bindings. The web shell omits desktop window controls, the embedded terminal and Git integrations.

Inter is bundled through Fontsource under the SIL Open Font License. Icons come from Lucide. See [package notices](public/licenses).
