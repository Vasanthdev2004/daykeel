"use client";

import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/shell/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogPopup,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
} from "@/shell/components/ui/alert-dialog";
import { Input } from "@/shell/components/ui/input";
import { useState, useRef, useEffect } from "react";
import {
  History,
  Archive,
  PanelsTopLeft,
  ShieldCheck,
  PanelRight,
  Pin,
  PinOff,
  Copy,
  Undo2,
  GitCompareArrows,
  Search,
  ReceiptText,
  Folder,
  SquarePen,
  MessageSquare,
  Calculator,
  Cpu,
  ArrowUpRight,
  Trash2,
  Wallet,
  FileUp,
  SettingsIcon,
} from "lucide-react";
import {
  CommandPalette,
  type WorkspaceCommand,
} from "@/shell/components/CommandPalette";
import { AppSidebarLayout } from "@/shell/components/AppSidebarLayout";
import { ThreadSidebar } from "@/shell/components/Sidebar";
import { SidebarInset } from "@/shell/components/ui/sidebar";
import { MenuItem, MenuSeparator } from "@/shell/components/ui/menu";
import { RightPanelToggle } from "@/shell/components/chat/PanelLayoutControls";
import { ChatHeader } from "@/shell/components/chat/ChatHeader";
import { ChatComposer } from "@/shell/components/chat/ChatComposer";
import { Button } from "@/shell/components/ui/button";
import { ActionButton } from "@/shell/components/ui/action-button";
import { closeOpenPopups } from "@/shell/components/ui/open-popups";
import { TooltipProvider } from "@/shell/components/ui/tooltip";
import { LibraryDialog } from "./library";
import { HistoryDialog } from "./history";
import { trackEdit, hasAccountAmounts } from "../lib/history";
import { Settings } from "./settings";
import { usePreferences } from "./preferences";
import { useMediaQuery } from "@/shell/hooks/useMediaQuery";
import { useResizableWidth } from "@/shell/hooks/useResizableWidth";
import { RightPanelResizeHandle } from "@/shell/components/preview/RightPanelResizeHandle";
import { RightPanelSheet } from "@/shell/components/RightPanelSheet";
import {
  initial,
  load,
  save,
  ask,
  previewDecision,
  duplicate,
  workspace,
  updateLedger,
  type Decision,
  type Workspace,
  type Store,
} from "../lib/tools";
import { type ProviderState } from "@/lib/providers";
import { generate, GenerationError } from "../lib/generate";
import { layout, validate, allowedFor, type View } from "../lib/layout-language";
import { forecast } from "../lib/forecast";
import { type Space, spaces } from "../lib/ledger";
import { original, type Scenario } from "../lib/scenarios";
import { Context } from "./context";

import { Inspector } from "./inspector";
import { CurrencyPicker } from "./currency-picker";
import { Transactions } from "./transactions";
import { CsvImport } from "./csv-import";
import {
  firstDate,
  transactionsSchema,
  type Transaction,
} from "../lib/transactions";
import {
  accountId,
  accountName,
  accounts,
  resetAccount,
  selectAccount,
} from "@/lib/accounts";
import { statementCurrent } from "@/lib/reconcile";
import { AccountDialog, type AccountView } from "./accounts";
import { useAutomaticRates } from "./automatic-rates";
import { Surface } from "./surface";

type Modal = "new" | "reset" | "bill" | "copy" | "rename" | "delete" | null;

export default function WorkspaceApp({
  initialProviders,
}: {
  initialProviders: ProviderState;
}) {
  const [providerState, setProviders] = useState(initialProviders);
  const [store, setStore] = useState(initial);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [history, setHistory] = useState<Store[]>([]);
  const sheet = useMediaQuery({ max: 980 });
  const { width, setWidth, handlers } = useResizableWidth({
    storageKey: "what-if.inspector.width",
    edge: "left",
    minWidth: 288,
    maxWidth: 420,
    defaultWidth: 324,
  });
  const gesture = useRef<{ store: Store; edited: boolean } | null>(null);
  const [inspector, setInspector] = useState<boolean | null>(null);
  const opened = inspector ?? !sheet;
  const [expanded, setExpanded] = useState(false);
  const maximized = opened && !sheet && expanded;
  const [day, setDay] = useState<number | null>(null);
  const [review, setReview] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [importCurrency, setImportCurrency] = useState("USD");
  const [accountView, setAccountView] = useState<AccountView | null>(null);
  const [pending, setPending] = useState<{
    next: Store;
    name: string;
    date: string;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [panel, setPanel] = useState<"history" | "templates" | "backup" | null>(
    null,
  );
  const [historyInitial, setHistoryInitial] = useState<string>();
  function openHistory(initial?: string) {
    cancel();
    setHistoryInitial(initial);
    setPanel("history");
  }
  function openLibrary(type: "templates" | "backup") {
    cancel();
    openSettings(false);
    setPanel(type);
  }
  const [manager, setManager] = useState<string | null>(null);
  const [actionTarget, setActionTarget] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [question, setQuestion] = useState("");
  const [message, notify] = useState("");
  const [generationError, setGenerationError] = useState<{
    message: string;
    prompt: string;
  } | null>(null);
  const [commandsOpen, setCommandsOpen] = useState(false);
  const {
    preferences,
    change: changePreferences,
    restore,
  } = usePreferences(ready, notify);
  const [settings, openSettings] = useState<false | "General" | "Providers">(
    false,
  );
  const [generation, setGeneration] = useState<{
    received: boolean;
    preview: Decision | null;
  } | null>(null);
  const waiting = generation !== null;
  const preview = generation?.preview ?? null;
  const readyBlocks = preview ? preview.code.split("\n").length - 1 : 0;
  const request = useRef<AbortController | null>(null);
  const main = useRef<HTMLDivElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  const w = store[store.current],
    l = w.ledger,
    t = w.tools.find((d) => d.id === w.active)!,
    p = t.plan;
  function cancel() {
    setGenerationError(null);
    request.current?.abort();
    request.current = null;
    setGeneration(null);
  }
  function commitStore(next: Store, remember = true, confirmed = false) {
    if (remember && !confirmed) {
      for (const prev of accounts(store)) {
        if (!prev.ledger.statements?.length) continue;
        const current = accounts(next).find(
          (a) => accountId(a) === accountId(prev),
        );
        if (!current || current.ledger === prev.ledger) continue;
        const changed = prev.ledger.statements.find(
          (st) =>
            statementCurrent(prev.ledger, st) &&
            !statementCurrent(current.ledger, st),
        );
        if (changed) {
          setPending({ next, name: accountName(prev), date: changed.date });
          return false;
        }
      }
    }
    cancel();
    const active = gesture.current;
    if (remember && !active?.edited)
      setHistory((h) => [...h.slice(-39), active?.store ?? store]);
    if (active) active.edited = true;
    setStore(next);
    return true;
  }
  function commit(next: Workspace, remember = true) {
    return commitStore({ ...store, [l.space]: next }, remember);
  }
  const target = w.tools.find((d) => d.id === actionTarget) ?? t;
  function decisionAction(
    action: "rename" | "duplicate" | "discard",
    decision: Decision,
  ) {
    if (action === "discard" && !decision.id.startsWith("copy-")) return;
    setActionTarget(decision.id);
    setModal(
      action === "discard"
        ? "delete"
        : action === "duplicate"
          ? "copy"
          : "rename",
    );
  }
  function changeQuestion(text: string) {
    setQuestion(text);
    setGenerationError(null);
  }
  function changeProvider(next: ProviderState) {
    cancel();
    setProviders(next);
  }
  // All panes share the proposed plan. Actions still target the saved decision.
  const shown = preview ?? t;
  const f = forecast(l, shown.plan),
    baseline = forecast(l, original(l));
  const personal = l.space === "Personal";
  const item = spaces[l.space].item;
  const ledgerName = accountName(store.Personal);
  const contentKey = l.space + ":" + accountId(w) + ":" + t.id;
  function openAccounts(view: AccountView = "accounts") {
    cancel();
    setManager(null);
    if (!personal) switchSpace("Personal");
    setAccountView(view);
  }
  function chooseAccount(id: string) {
    setAccountView(null);
    if (personal && id === accountId(w)) return;
    cancel();
    setStore(selectAccount(store, id));
    setManager(null);
    dismiss();
  }
  function applyAccounts(next: Store) {
    if (next === store) return false;
    const switching = accountId(store.Personal) !== accountId(next.Personal);
    if (!commitStore(next)) return false;
    if (switching) dismiss();
    return true;
  }
  useEffect(() => {
    queueMicrotask(() => {
      try {
        setStore(load());
      } catch {
        setFailed(true);
        notify(
          "Couldn’t read your saved ledger. This session is temporary and your saved data is unchanged.",
        );
      }
      restore();
      setReady(true);
    });
  }, [restore]);
  useEffect(() => {
    if (ready && !failed) {
      try {
        save(store);
      } catch {
        queueMicrotask(() => setFailed(true));
      }
    }
  }, [store, ready, failed]);
  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => notify(""), 5200);
      return () => clearTimeout(timer);
    }
  }, [message]);
  useEffect(() => {
    function handleWorkspaceShortcut(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        Array.from(
          document.querySelectorAll("[role=dialog],[role=alertdialog]"),
        ).some(
          (panel) =>
            !panel.hasAttribute("data-closed") && panel.checkVisibility(),
        )
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandsOpen(true);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        closeOpenPopups();
        openSettings("General");
      }
      if (
        e.key === "Escape" &&
        !document.querySelector("[role=menu], [role=listbox]")
      ) {
        if (request.current) {
          cancel();
          return;
        }
        if (maximized) {
          setExpanded(false);
          return;
        }
        setGenerationError(null);
        setInspector(null);
        setDay(null);
        notify("");
      }
    }
    window.addEventListener("keydown", handleWorkspaceShortcut);
    return () => window.removeEventListener("keydown", handleWorkspaceShortcut);
  }, [maximized]);

  function update(delta: Partial<Decision>, generated = false) {
    commit({
      ...w,
      tools: w.tools.map((d) =>
        d.id === t.id
          ? gesture.current?.edited
            ? { ...d, ...delta }
            : trackEdit(w, d, { ...d, ...delta }, generated)
          : d,
      ),
    });
  }
  function top() {
    main.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }
  function edit(patch: Partial<Scenario>, view?: View) {
    const plan = { ...p, ...patch };
    if (plan.personal && plan.price && !plan.personal.spendOn)
      plan.personal = { ...plan.personal, spendOn: firstDate(l.transactions) };
    if (p.locked && plan.purchase !== p.purchase) return;
    const accepted = patch.early !== undefined && view === "split";
    update({
      plan,
      ...(view ? { code: layout(view) } : {}),
      ...(accepted ? { seen: l.revision } : {}),
    });
    if (view) top();
  }
  function tab(next: boolean) {
    setDay(null);
    setReview(next);
    setInspector(true);
  }
  function dismiss() {
    setExpanded(false);
    setInspector(null);
    setDay(null);
    setReview(false);
    setModal(null);
    setQuestion("");
    notify("");
    top();
  }
  function switchSpace(space: Space) {
    cancel();
    setStore({ ...store, current: space });
    setHistory([]);
    dismiss();
  }
  function undo() {
    cancel();
    if (history.length) {
      setStore(history.at(-1)!);
      setHistory(history.slice(0, -1));
      dismiss();
    }
  }
  async function send(q: string) {
    q = q.trim();
    if (!q || waiting || request.current) return;
    notify("");
    setGenerationError(null);
    const controller = new AbortController();
    request.current = controller;
    try {
      setGeneration({ received: false, preview: null });
      let lastCode: string | undefined;
      let scrolled = false;
      const response = await generate(
        t,
        q,
        controller.signal,
        providerState.active,
        (partial) => {
          if (request.current !== controller || controller.signal.aborted)
            return;
          const next = previewDecision(t, q, partial, l);
          const code = next?.code ?? "";
          if (code === lastCode) return;
          lastCode = code;
          setGeneration({ received: true, preview: next });
          if (next && !scrolled) {
            top();
            scrolled = true;
          }
        },
      );
      if (request.current !== controller || controller.signal.aborted) return;
      const next = ask(t, q, response, l);
      if (!next) {
        const code = validate(response, t.generated ? t.code : undefined);
        setGenerationError({
          message:
            code && allowedFor(code, !!t.plan.personal)
              ? "I couldn’t apply those details safely. Check the date, currency or payment. Your previous plan is unchanged."
              : "That layout failed validation. Your previous view is safe.",
          prompt: q,
        });
        return;
      }
      // Committing an edit cancels pending generation. This one already finished.
      request.current = null;
      update(next, true);
      setQuestion((current) => (current.trim() === q ? "" : current));
      setDay(null);
      top();
    } catch (e) {
      if (!controller.signal.aborted)
        setGenerationError({
          prompt: q,
          message:
            e instanceof GenerationError
              ? e.message
              : "Couldn’t generate a layout. Your previous view is safe.",
        });
    } finally {
      if (request.current === controller) {
        request.current = null;
        setGeneration(null);
      }
    }
  }
  const suggestions = personal
    ? [
        "How much can I spend?",
        "What if my client pays 2 weeks late?",
        "Review subscriptions",
      ]
    : p.early > 0n
      ? ["Why this amount?", "Compare options", "Show timeline"]
      : p.invoice <= 11
        ? [
            "Client pays 2 weeks late",
            "How much can I spend?",
            "Compare options",
          ]
        : p.locked
          ? ["Why this amount?", "Show invoice split", "How much can I spend?"]
          : [
              "Rent can’t move. Options?",
              "Keep the " + item.toLowerCase() + " date",
              "How much can I spend?",
            ];
  const select = (d: Decision) => {
    if (d.id === t.id) return;
    commit({ ...w, active: d.id }, false);
    dismiss();
  };
  function pin(d: Decision) {
    commit({
      ...w,
      tools: w.tools.map((x) =>
        x.id === d.id ? { ...x, pinned: !x.pinned } : x,
      ),
    });
  }
  function setLedger(patch: Parameters<typeof updateLedger>[1]) {
    if (
      patch.accountCurrency &&
      w.tools.some((d) => hasAccountAmounts(d.plan))
    ) {
      notify(
        "Clear proposed purchases and plan amounts before changing account currency.",
      );
      return;
    }
    const current = gesture.current?.store[l.space] ?? w;
    commit(updateLedger(current, patch));
  }
  function manage(initial: string) {
    if (
      store.Personal.ledger.transactions.find((row) => row.id === initial)
        ?.transferId
    ) {
      openAccounts("transfer");
      return;
    }
    setAccountView(null);
    cancel();
    setImportCurrency(store.Personal.ledger.accountCurrency);
    setManager(initial);
  }
  function saveTransactions(rows: Transaction[]) {
    const validated = transactionsSchema.safeParse(rows);
    if (!validated.success) {
      notify("Check the dates, currencies and amounts before saving.");
      return;
    }
    const next = updateLedger(store.Personal, {
      transactions: rows,
      ...(manager === "import" &&
      importCurrency !== store.Personal.ledger.accountCurrency
        ? { accountCurrency: importCurrency }
        : {}),
    });
    if (personal) {
      if (!commit(next)) return;
    } else {
      setHistory([]);
      if (!commitStore({ ...store, Personal: next, current: "Personal" }))
        return;
      dismiss();
    }
    setManager(null);
    setDay(null);
    if (sheet) setInspector(false);
    notify(
      manager === "import"
        ? "Imported " +
            (rows.length - store.Personal.ledger.transactions.length) +
            (rows.length - store.Personal.ledger.transactions.length === 1
              ? " transaction"
              : " transactions") +
            " into " +
            ledgerName +
            "."
        : "Personal ledger updated.",
    );
  }
  const otherSpace = l.space === "Studio" ? "Household" : "Studio";
  const commands: WorkspaceCommand[] = [
    {
      id: "templates",
      label: "Decision templates",
      icon: PanelsTopLeft,
      run: () => openLibrary("templates"),
    },
    {
      id: "backup",
      label: "Backup and restore",
      icon: Archive,
      run: () => openLibrary("backup"),
    },
    {
      id: "history",
      label: "Decision history",
      icon: History,
      run: () => openHistory(),
    },
    {
      id: "approve",
      label: t.origin ? "Adopt scenario" : "Approve plan",
      icon: ShieldCheck,
      run: () => openHistory("approve"),
    },
    {
      id: "personal",
      label: "Open Personal ledger",
      icon: Wallet,
      run: () => switchSpace("Personal"),
    },
    {
      id: "transactions",
      label: "Manage transactions",
      icon: Wallet,
      run: () => manage("list"),
    },
    {
      id: "transaction",
      label: "Add transaction",
      icon: ReceiptText,
      run: () => manage("add"),
    },
    {
      id: "import",
      label: "Import CSV",
      icon: FileUp,
      run: () => manage("import"),
    },
    {
      id: "manage-accounts",
      label: "Manage accounts",
      icon: Wallet,
      run: () => openAccounts(),
    },
    {
      id: "transfer",
      label: "Record or match transfers",
      icon: GitCompareArrows,
      run: () => openAccounts("transfer"),
    },
    {
      id: "reconcile",
      label: "Reconcile a statement",
      icon: Calculator,
      run: () => openAccounts("reconcile"),
    },
    ...accounts(store).map((acct) => ({
      id: "account-" + accountId(acct),
      label: "Switch to " + accountName(acct),
      group: "Account",
      icon: Wallet,
      run: () => chooseAccount(accountId(acct)),
    })),
    ...w.tools.map((d) => ({
      id: "decision-" + d.id,
      label: d.name,
      group: "Decision",
      icon: d.pinned ? Pin : MessageSquare,
      run: () => select(d),
    })),
    {
      id: "new",
      label: "New decision",
      icon: SquarePen,
      run: () => setModal("new"),
    },
    {
      id: "duplicate",
      label: "Duplicate scenario",
      icon: Copy,
      run: () => decisionAction("duplicate", t),
    },
    {
      id: "pin",
      label: t.pinned ? "Unpin decision" : "Pin decision",
      icon: t.pinned ? PinOff : Pin,
      run: () => pin(t),
    },
    {
      id: "assumptions",
      label: "Edit assumptions",
      icon: PanelRight,
      run: () => tab(false),
    },
    {
      id: "review",
      label: "Compare with original",
      icon: GitCompareArrows,
      run: () => tab(true),
    },
    {
      id: "space",
      label: "Switch to " + otherSpace,
      icon: Folder,
      run: () => switchSpace(otherSpace),
    },
    {
      id: "settings",
      label: "Settings",
      icon: SettingsIcon,
      shortcut: "Ctrl+,",
      run: () => openSettings("General"),
    },
    {
      id: "providers",
      label: "Provider and model settings",
      icon: Cpu,
      run: () => openSettings("Providers"),
    },
    ...(!personal && !l.renewal
      ? [
          {
            id: "bill",
            label: "Add sample bill",
            icon: ReceiptText,
            run: () => setModal("bill"),
          },
        ]
      : []),
    ...(!personal && !f.blocked
      ? [12, 31].map((date) => ({
          id: "day-" + date,
          label: "March " + date + " calculation",
          icon: Calculator,
          run: () => {
            setDay(date);
            setInspector(true);
          },
        }))
      : []),
  ];
  const fx = useAutomaticRates(
    l,
    (transactions, manual) => {
      if (
        !personal ||
        request.current ||
        gesture.current ||
        transactions === l.transactions
      )
        return;
      commit(
        updateLedger(w, { transactions }, "Reference rates updated"),
        manual,
      );
    },
    !!(
      waiting ||
      dragging ||
      manager ||
      modal ||
      panel ||
      accountView ||
      pending
    ),
  );
  const inspectorView = (
    <Inspector
      key={contentKey}
      review={review}
      previewing={!!preview}
      day={day}
      tab={tab}
      maximized={maximized}
      toggleMaximized={sheet ? undefined : () => setExpanded(!expanded)}
      close={() => {
        setExpanded(false);
        setInspector(false);
        if (!sheet)
          requestAnimationFrame(() =>
            main.current?.focus({ preventScroll: true }),
          );
      }}
      add={() => setModal("bill")}
    />
  );
  if (!ready) return null;
  return (
    <TooltipProvider>
      <Context.Provider
        value={{
          l,
          book: store,
          openHistory,
          openLibrary,
          openAccounts,
          chooseAccount,
          applyAccounts,
          accountName: ledgerName,
          fx,
          p: shown.plan,
          t: shown,
          f,
          baseline,
          preferences,
          changePreferences,
          update,
          edit,
          notify,
          editQuestion: (text: string) => {
            changeQuestion(text);
            inputRef.current?.focus();
          },
          compare: () => tab(true),
          show: (d) => {
            setInspector(true);
            setDay(d);
          },
          setLedger,
          manage,
          begin: () => {
            setDragging(true);
            gesture.current = { store, edited: false };
          },
          end: () => {
            setDragging(false);
            gesture.current = null;
          },
        }}
      >
        <AppSidebarLayout
          sidebar={
            <ThreadSidebar
              workspace={w}
              preview={preview}
              onManage={manage}
              onAccounts={() => openAccounts()}
              onChange={switchSpace}
              onNew={() => setModal("new")}
              onReset={() => setModal("reset")}
              onSettings={() => openSettings("General")}
              onSelect={select}
              onPin={pin}
              onDecisionAction={decisionAction}
            />
          }
        >
          <SidebarInset className={maximized ? "hidden" : undefined}>
            <ChatHeader
              key={contentKey}
              space={l.space}
              title={t.name}
              rename={(name) => update({ name })}
              onEmpty={() => notify("Enter a name for the decision.")}
              onNew={() => setModal("new")}
              actions={
                <>
                  <MenuItem onClick={() => decisionAction("duplicate", t)}>
                    <Copy />
                    Duplicate scenario
                  </MenuItem>
                  <MenuItem onClick={() => pin(t)}>
                    {t.pinned ? <PinOff /> : <Pin />}
                    {t.pinned ? "Unpin decision" : "Pin decision"}
                  </MenuItem>
                  <MenuItem onClick={() => tab(true)}>
                    <GitCompareArrows /> Compare with original
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem onClick={() => openHistory()}>
                    <History />
                    Decision history
                  </MenuItem>
                  <MenuItem onClick={() => openHistory("approve")}>
                    <ShieldCheck />
                    {t.origin ? "Adopt scenario" : "Approve plan"}
                  </MenuItem>
                  <MenuItem onClick={() => openLibrary("templates")}>
                    <PanelsTopLeft />
                    Decision templates
                  </MenuItem>
                  <MenuItem onClick={() => setCommandsOpen(true)}>
                    <Search /> All commands
                  </MenuItem>
                  {t.id.startsWith("copy-") && (
                    <>
                      <MenuSeparator />
                      <MenuItem
                        variant="destructive"
                        onClick={() => decisionAction("discard", t)}
                      >
                        <Trash2 />
                        Discard scenario
                      </MenuItem>
                    </>
                  )}
                </>
              }
            >
              <ActionButton
                variant="ghost-muted"
                size="icon-sm"
                aria-label="Undo"
                disabled={!history.length}
                onClick={undo}
              >
                <Undo2 />
              </ActionButton>
              <ActionButton
                className="hidden sm:inline-flex"
                aria-label="Decision history"
                onClick={() => openHistory()}
              >
                <History />
              </ActionButton>
              <ActionButton
                variant="ghost-muted"
                size="icon-sm"
                className={
                  t.pinned
                    ? "hidden sm:inline-flex text-warning-foreground"
                    : "hidden sm:inline-flex"
                }
                aria-label={t.pinned ? "Unpin decision" : "Pin decision"}
                onClick={() => pin(t)}
              >
                {t.pinned ? <PinOff /> : <Pin />}
              </ActionButton>
              <ActionButton
                variant="ghost"
                size="xs"
                aria-label="Compare"
                hint="Compare with original"
                onClick={() => tab(true)}
              >
                <GitCompareArrows />
                <span className="hidden sm:inline">Compare</span>
              </ActionButton>
              <RightPanelToggle open={opened} onChange={setInspector} />
              <ActionButton
                aria-label="Open settings"
                hint="Settings"
                onClick={() => openSettings("General")}
                className="md:hidden"
              >
                <SettingsIcon />
              </ActionButton>
            </ChatHeader>
            <div
              className="min-h-0 flex-1 overflow-y-auto px-(--workspace-gutter)"
              tabIndex={-1}
              ref={main}
            >
              <article
                key={contentKey}
                aria-busy={waiting}
                data-layout-phase={
                  preview ? "streaming" : waiting ? "waiting" : "ready"
                }
                data-ready-blocks={preview ? readyBlocks : undefined}
                inert={!!preview}
                className="finance mx-auto max-w-(--chat-content-max-width) pt-5 pb-6"
              >
                <Surface streaming={!!preview} />
              </article>
            </div>
            <ChatComposer
              t={t}
              w={w}
              providerState={providerState}
              inputRef={inputRef}
              onProviderChange={changeProvider}
              onProviders={() => openSettings("Providers")}
              suggestions={preferences.suggestions ? suggestions : []}
              enterToSend={preferences.enterToSend}
              onNew={() => setModal("new")}
              value={question}
              change={changeQuestion}
              waiting={waiting}
              streamProgress={
                generation
                  ? { received: generation.received, blocks: readyBlocks }
                  : undefined
              }
              onStop={cancel}
              onCommands={() => setCommandsOpen(true)}
              message={
                generationError?.message ||
                message ||
                (failed
                  ? "Local storage unavailable. Changes are temporary."
                  : "")
              }
              onDismiss={
                generationError || message
                  ? () => {
                      setGenerationError(null);
                      notify("");
                    }
                  : undefined
              }
              retry={
                generationError ? () => send(generationError.prompt) : undefined
              }
              send={send}
              select={select}
              manage={manage}
              add={() => setModal("bill")}
              edit={() => tab(false)}
            />
          </SidebarInset>
          {sheet ? (
            <RightPanelSheet
              open={opened}
              animationDurationMs={180}
              onClose={() => {
                setInspector(false);
                setExpanded(false);
              }}
            >
              {inspectorView}
            </RightPanelSheet>
          ) : (
            opened && (
              <aside
                style={
                  { "--resizable-width": width + "px" } as React.CSSProperties
                }
                className={
                  maximized
                    ? "relative min-w-0 flex-1"
                    : "relative w-(--resizable-width) max-w-[33vw] shrink-0 border-l"
                }
              >
                {!maximized && (
                  <RightPanelResizeHandle
                    handlers={handlers}
                    label="Resize inspector"
                    tabIndex={0}
                    aria-valuenow={width}
                    aria-valuemin={288}
                    aria-valuemax={420}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                        e.preventDefault();
                        setWidth(width + (e.key === "ArrowLeft" ? 16 : -16));
                      }
                    }}
                  />
                )}
                {inspectorView}
              </aside>
            )
          )}
        </AppSidebarLayout>
        {settings && (
          <Settings
            state={providerState}
            initialCategory={settings}
            onProviders={changeProvider}
            onClose={() => openSettings(false)}
          />
        )}
        {(panel === "templates" || panel === "backup") && (
          <LibraryDialog
            mode={panel}
            onClose={() => setPanel(null)}
            onCommit={(next, replace) => {
              if (replace) {
                // localStorage replaces one key atomically. Preserve the open book if it fails.
                try {
                  save(next);
                } catch {
                  return false;
                }
                setFailed(false);
              }
              const ok = commitStore(next, true, !!replace);
              if (ok && (replace || next[store.current].active !== w.active))
                dismiss();
              return ok;
            }}
          />
        )}
        {panel === "history" && (
          <HistoryDialog
            initial={historyInitial}
            onCommit={(next) => {
              commit(next);
              setDay(null);
            }}
            onClose={() => setPanel(null)}
          />
        )}
        {commandsOpen && (
          <CommandPalette
            commands={commands}
            onClose={() => setCommandsOpen(false)}
          />
        )}
        {accountView && (
          <AccountDialog
            initial={accountView}
            onClose={() => setAccountView(null)}
          />
        )}
        {pending && (
          <AlertDialog
            open
            onOpenChange={(open) => {
              if (!open) setPending(null);
            }}
          >
            <AlertDialogPopup className="max-w-md">
              <AlertDialogHeader>
                <AlertDialogTitle>
                  Reopen reconciled statements?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  This changes a settled balance or entry on the {pending.date}{" "}
                  statement for {pending.name}. Affected statements will need
                  review.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogAction
                  variant="outline"
                  onClick={() => setPending(null)}
                >
                  Cancel
                </AlertDialogAction>
                <Button
                  variant="destructive"
                  onClick={() => {
                    commitStore(pending.next, true, true);
                    setManager(null);
                    setAccountView(null);
                    setDay(null);
                    setPending(null);
                    notify(
                      "Changes saved. Review affected statements in Accounts.",
                    );
                  }}
                >
                  Reopen and save
                </Button>
              </AlertDialogFooter>
            </AlertDialogPopup>
          </AlertDialog>
        )}
        {manager !== null && (
          <Dialog
            open
            onOpenChange={(open) => {
              if (!open) setManager(null);
            }}
          >
            <DialogPopup
              className={manager === "import" ? "max-w-3xl" : "max-w-2xl"}
            >
              {manager === "import" ? (
                <>
                  <DialogHeader>
                    <DialogTitle>Import CSV</DialogTitle>
                    <DialogDescription>
                      Review transactions before adding them to {ledgerName}.
                      Your file stays on this device.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="min-h-0 overflow-y-auto px-5 pb-5">
                    {!store.Personal.ledger.statements?.length &&
                      store.Personal.ledger.transactions.length === 0 &&
                      store.Personal.ledger.opening === 0n &&
                      store.Personal.ledger.reserve === 0n &&
                      !store.Personal.tools.some((t) =>
                        hasAccountAmounts(t.plan),
                      ) && (
                        <div className="mb-3 flex items-center justify-between gap-3 text-sm text-muted-foreground">
                          <span>Account currency</span>
                          <div className="w-28">
                            <CurrencyPicker
                              value={importCurrency}
                              label={"Account currency · " + importCurrency}
                              onChange={setImportCurrency}
                            />
                          </div>
                        </div>
                      )}
                    <CsvImport
                      accountCurrency={importCurrency}
                      existing={store.Personal.ledger.transactions}
                      onImport={(rows) =>
                        saveTransactions([
                          ...store.Personal.ledger.transactions,
                          ...rows,
                        ])
                      }
                      onCancel={() => setManager(null)}
                    />
                  </div>
                </>
              ) : (
                <Transactions
                  accountName={ledgerName}
                  onTransfers={() => openAccounts("transfer")}
                  accountCurrency={store.Personal.ledger.accountCurrency}
                  initial={manager}
                  rows={store.Personal.ledger.transactions}
                  onSave={saveTransactions}
                  onClose={() => setManager(null)}
                  onImport={() => setManager("import")}
                />
              )}
            </DialogPopup>
          </Dialog>
        )}
        {modal === "reset" || modal === "delete" ? (
          <AlertDialog
            open
            onOpenChange={(open) => {
              if (!open) setModal(null);
            }}
          >
            <AlertDialogPopup className="max-w-md">
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {modal === "reset"
                    ? "Reset " + (personal ? ledgerName : l.space) + "?"
                    : "Discard scenario?"}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {modal === "reset"
                    ? personal
                      ? l.transactions.some((row) => row.transferId)
                        ? "Unlink transfers in Accounts before resetting this account."
                        : "Clear this account’s transactions, statements, saved decisions and settings. Other accounts and samples stay unchanged."
                      : "Restore the sample facts and remove saved edits and copies in this workspace."
                    : `Remove “${target.name}” and its saved changes.`}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogAction
                  variant="outline"
                  onClick={() => setModal(null)}
                >
                  Cancel
                </AlertDialogAction>
                <Button
                  variant="destructive"
                  disabled={
                    modal === "reset" &&
                    personal &&
                    l.transactions.some((row) => row.transferId)
                  }
                  onClick={() => {
                    if (
                      modal === "delete" &&
                      (!target.id.startsWith("copy-") ||
                        target.id !== actionTarget)
                    )
                      return;
                    commit(
                      modal === "reset"
                        ? personal
                          ? resetAccount(w)
                          : workspace(l.space)
                        : {
                            ...w,
                            tools: w.tools.filter((d) => d.id !== target.id),
                            active: target.id === t.id ? "purchase" : t.id,
                          },
                    );
                    if (modal === "delete" && target.id !== t.id)
                      setModal(null);
                    else dismiss();
                  }}
                >
                  {modal === "reset"
                    ? personal
                      ? "Reset account"
                      : "Reset sample"
                    : "Discard copy"}
                </Button>
              </AlertDialogFooter>
            </AlertDialogPopup>
          </AlertDialog>
        ) : (
          modal && (
            <Dialog
              open
              onOpenChange={(open) => {
                if (!open) setModal(null);
              }}
            >
              <DialogPopup className="max-w-md">
                <DialogHeader>
                  <DialogTitle>
                    {
                      {
                        new: "New decision",
                        bill: "Add sample bill",
                        copy: "Duplicate scenario",
                        rename: "Rename decision",
                      }[modal]
                    }
                  </DialogTitle>
                </DialogHeader>
                <div className="px-6 pb-6">
                  {modal === "new" ? (
                    <>
                      <DialogDescription className="mb-4">
                        {personal
                          ? "Start from your ledger without scenario changes."
                          : "Start from the original March sample."}
                      </DialogDescription>
                      {workspace(l.space).tools.map((d) => (
                        <Button
                          variant="ghost"
                          size="multiline"
                          className="w-full justify-between py-3 text-left"
                          key={d.id}
                          onClick={() => {
                            commit(duplicate(w, { ...d, seen: l.revision }));
                            dismiss();
                          }}
                        >
                          {d.question}
                          <ArrowUpRight />
                        </Button>
                      ))}
                    </>
                  ) : modal === "bill" ? (
                    <>
                      <DialogDescription className="mb-4">
                        Add a €200 software renewal on March 9 to {l.space}. All
                        saved plans here will recalculate.
                      </DialogDescription>
                      <Button
                        size="sm"
                        onClick={() => {
                          commit(updateLedger(w, { renewal: true }));
                          dismiss();
                        }}
                      >
                        Confirm renewal
                      </Button>
                    </>
                  ) : (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const name = String(
                          new FormData(e.currentTarget).get("name"),
                        ).trim();
                        if (modal === "rename") {
                          if (!name) return;
                          if (name !== target.name) {
                            commit({
                              ...w,
                              tools: w.tools.map((d) =>
                                d.id === target.id ? { ...d, name } : d,
                              ),
                            });
                          }
                          setModal(null);
                          return;
                        }
                        commit(duplicate(w, target, name));
                        dismiss();
                      }}
                    >
                      <DialogDescription className="mb-4">
                        {modal === "rename"
                          ? "Choose a name for this decision."
                          : "Keep this plan intact and try different dates or amounts in a copy."}
                      </DialogDescription>
                      <Input
                        autoFocus
                        name="name"
                        aria-label={
                          modal === "rename" ? "Decision name" : "Scenario name"
                        }
                        required={modal === "rename"}
                        pattern={modal === "rename" ? ".*\\S.*" : undefined}
                        onFocus={(e) => e.currentTarget.select()}
                        maxLength={42}
                        defaultValue={
                          modal === "rename"
                            ? target.name
                            : target.name + " · " + (w.counter + 1)
                        }
                      />
                      <Button type="submit" size="sm" className="mt-4">
                        {modal === "rename" ? "Rename" : "Create copy"}
                      </Button>
                    </form>
                  )}
                </div>
              </DialogPopup>
            </Dialog>
          )
        )}
      </Context.Provider>
    </TooltipProvider>
  );
}
