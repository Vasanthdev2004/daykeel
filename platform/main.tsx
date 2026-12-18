import "./cancellation";
import "@fontsource-variable/inter";
import "@/shell/index.css";
import "@/app/globals.css";
import { createRoot } from "react-dom/client";
import LedgerEditor from "@/components/ledger-editor";
import { connect } from "@runtime";
import { installTransport } from "@/lib/transport";
import { Button } from "@/shell/components/ui/button";

const root = createRoot(document.getElementById("root")!);
connect()
  .then(({ state, transport }) => {
    if (transport) installTransport(transport);
    document.documentElement.dataset.platform = state.platform;
    root.render(<LedgerEditor initialProviders={state} />);
  })
  .catch(() => {
    root.render(
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-sm">
        <p>Daykeel couldn’t open the device connection.</p>
        <Button onClick={() => location.reload()}>Retry</Button>
      </main>,
    );
  });
