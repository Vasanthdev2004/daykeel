<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/logos/lockup-white.svg">
    <img alt="Daykeel" src="brand/logos/lockup-primary.svg" width="330">
  </picture>
</h1>

<p align="center">
  <strong>Cash flow, day by day.</strong><br>
  A planner for freelancers whose clients pay late and whose bills arrive on time.
</p>

<p align="center">
  <a href="https://daykeel.vercel.app/"><strong>Daykeel</strong></a> ·
  <a href="https://daykeel.vercel.app/try/"><strong>Try the demo</strong></a> ·
  <a href="https://daykeel.vercel.app/#downloads">Download the apps</a> ·
  <a href="#run-locally">Run the app</a> ·
  <a href="#built-with-openui">How OpenUI works</a> ·
  <a href="GUIDE.md">Full guide</a>
</p>

**A ¥163,500 camera leaves $800 after rent. One yen more leaves $799.99.**

[Watch the 64-second demo](https://daykeel.vercel.app/films/daykeel-one-yen.mp4) · [Watch two live OpenUI requests with a €937 counteroffer, uncut](https://daykeel.vercel.app/films/daykeel-live-openui.mp4)

A photographer needs a camera for a shoot on March 8. Rent is due on the 12th. The client just moved a €3,000 payment to the 19th. The photographer will finish March with $3,000 but fall $300 short on rent day.

Daykeel answers the next question with a control you can use. Ask for a split payment and you get an invoice editor. When the client offers only €900 up front, change the question to *“What camera can I afford?”* OpenUI replaces the editor with a price calculator. Drag the offer to see the limit change.

[![Daykeel replaces the split editor with a camera budget. A €900 advance allows a ¥163,500 camera while preserving $800 after rent.](docs/media/counteroffer.gif)](#try-the-late-invoice)

## Try the late invoice

[Open the interactive demo](https://daykeel.vercel.app/try/) or [download the sample ZIP](https://daykeel.vercel.app/downloads/v0.1.1/Daykeel-Try.zip), extract it and open **`daykeel-try.html`** in a browser. It works offline with fictional data. You don’t need an account, an API key or a bank connection.

| Try this | Watch what changes |
| --- | --- |
| **Move payment to Mar 19** | The month still ends at $3,000. After rent on March 12, the balance falls to **−$300**. |
| **How much do I need early?** | €1,000 by March 11 would cover rent and leave the **$800 reserve** intact. |
| **Client can only pay €900** | The original camera leaves just $690. The client’s offer falls $110 short of the reserve. |
| **Find a cheaper camera** | The new ceiling is **¥163,500**. Try moving the offer slider. |
| **Try ¥1 more** | The balance falls to **$799.99**. Undo the yen and preview the client request. |

The draft asks for €900 by March 11 and €2,100 on March 19. Your balance stays private. Daykeel never sends the message or moves money.

The [offline sample](platform/try/main.tsx) uses preset OpenUI layouts and the real local calculation engine. Choose **View sample OpenUI layout** to inspect a screen. The full app can also generate layouts from your own questions.

## Built with OpenUI

In **Plan**, the model chooses controls. Daykeel supplies the amounts from the ledger. Here’s the OpenUI Lang program from the first question in the demo.

```text
root = Decision([verdict, split, draft, chart])
verdict = VerdictBanner("purchase")
split = SplitEditor("invoice")
draft = DraftCard("invoice")
chart = CashTimeline("invoice")
```

*“They can only do €900. I can change cameras. What’s my budget?”* The follow-up takes two lines.

```text
root = Decision([verdict, counter, chart])
counter = Counteroffer("purchase")
```

Daykeel merges the edit by statement name. The verdict and timeline stay in place. The new calculator reads the same purchase date, invoice and reserve. Moving its slider makes **zero additional model calls**.

| Inside the app | Source |
| --- | --- |
| Register the components that the model may choose | [Decision controls](src/components/surface.tsx) · [Dashboard catalog](src/lib/dashboard-catalog.ts) |
| Preview complete sections as they arrive and validate the final program | [Streaming preview](src/lib/layout-preview.ts) · [Layout validation](src/lib/layout-language.ts) |
| Replay the ledger in date order, settle currencies and test a price against the reserve | [Forecast](src/lib/forecast.ts) · [Money](src/lib/money.ts) · [Solver](src/lib/solver.ts) |
| Answer a dated spending question while keeping existing commitments | [Ask Daykeel](src/lib/agent-queries.ts) · [Regression tests](tests/extra-spending-currency.test.ts) |

The sample assumes €1 = $1.10 and $1 = ¥150. Daykeel stores money in integer minor units and rounds each settlement once. That’s why a single yen can change the answer. [Calculation rules](GUIDE.md#calculation-rules)

## Run locally

Use **Node.js 24 or newer** and npm. Run these commands on your own computer.

```sh
git clone https://github.com/Vasanthdev2004/daykeel.git
cd daykeel
npm ci
npm run dev
```

Open [localhost](http://127.0.0.1:3000) and choose **Try the late invoice** or **New workspace**. Set your currency, opening balance and reserve. Add a transaction or import a [sample CSV](public/sample-transactions.csv).

For a generated layout, connect a model in **Settings → Providers**. In **Studio → Late payment**, ask *“Keep the camera date and show me an invoice split and a draft.”* Open **View layout** to inspect the result. [Provider setup and data sharing](GUIDE.md#layout-generation-and-data)

> Keep the full server private. It can use your local CLI sign-ins and API keys. For a public demo, serve the [static sample](site/README.md) on its own.

## Follow up on a decision

Open **Today → Decision scorecard**. Record why you chose a plan, what you expect and when to check back. Daykeel saves the forecast low, reserve and closing balance at that moment. When you review the decision, enter what happened and optionally the lowest balance you saw. The scorecard compares it with the original forecast, even if you changed the plan later. Only reviewed outcomes count toward your success rate.

## Protect your workspaces

Open **Settings → Data and privacy → Set up vault** to encrypt all workspaces, scorecards, conversations and review schedules on this device. Encryption is optional. Until you enable it, local workspace data and backups are plain text. An enabled vault locks after 15 minutes of inactivity and encrypts new workspace backups with your vault password.

Keep your password safe. Daykeel cannot reset it. See [vault and backup instructions](GUIDE.md#encrypted-vault) before moving devices or changing passwords.

## Desktop and mobile

![The same camera decision in the Windows desktop app and the Android app](docs/media/apps.jpg)

- **Web** opens on Today. Replay the month, inspect the lowest day or test a purchase against a late invoice.
- **Desktop** can share its ledger and model with one approved phone on a trusted local network. An approved phone can access every workspace.
- **Mobile** lets you scan a receipt on the device, test the purchase and review the result before saving. Separate workspaces keep business and personal accounts apart.

The images show the Windows app and an Android emulator. The repository also includes build targets for macOS and the iOS Simulator. [Desktop builds](desktop/README.md) · [Mobile builds](mobile/README.md) · [All platform instructions](GUIDE.md#install-and-build)

### Use the desktop from your phone

Open **Settings → Devices → Connect phone** on the desktop. Scan the temporary QR code, compare the six digits on both screens and approve the connection on the desktop. [Pairing, access and disconnecting](GUIDE.md#use-the-desktop-from-your-phone)

### Voice input

In a browser or on Windows, select the microphone or hold Space in an empty composer. Your selected provider transcribes the audio. Review dates and amounts before sending. [Supported providers and permissions](GUIDE.md#voice-input)

## Checks

```sh
npm test
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

The default browser suite uses simulated provider responses. [Live model tests](GUIDE.md#checks) are opt-in. To rebuild the offline demo after `npm ci`, run `npm --prefix site run build:try` and open `build/daykeel-try.html`.

## Sources

Built by [Vasanth T](https://github.com/Vasanthdev2004) with [OpenUI](https://github.com/thesysdev/openui) for the **Application** track of [Burn the Chat](https://www.burnthechat.com/).

[Source credits and notices](GUIDE.md#sources) · [OpenUI versions and telemetry](GUIDE.md#built-with-openui) · [Brand assets](brand/README.md) · [Sample scenarios](examples/freelancer/README.md)

## License

Daykeel’s original code is available under the [Apache License 2.0](LICENSE). [Third-party components](third-party) and [bundled packages](public/licenses) retain their own licenses.
