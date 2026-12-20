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
import { DecisionDialog, type DecisionAction } from "./decision-dialog";
import { WorkspaceDialog } from "./workspace-dialog";
import {
  isCustomWorkspace,
  selectWorkspace,
  workspaceId,
  workspaceName,
  workspaceOptions,
} from "../lib/workspaces";
import {
  useState,
  useRef,
  useEffect,
  useEffectEvent,
  useSyncExternalStore,
} from "react";
import {
  getPhone,
  noPhone,
  observePhone,
  type PhoneSession,
  type HostWrite,
} from "../lib/companion";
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
  CircleAlert,
  CircleCheck,
  GitCompareArrows,
  Search,
  ReceiptText,
  Folder,
  FolderPlus,
  Pencil,
  SquarePen,
  MessageSquare,
  Calculator,
  Cpu,
  Trash2,
  Wallet,
  LayoutDashboard,
  FileUp,
  SettingsIcon,
  Smartphone,
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  LockKeyhole,
} from "lucide-react";
import {
  CommandPalette,
  type WorkspaceCommand,
} from "@/shell/components/CommandPalette";
import { AppSidebarLayout } from "@/shell/components/AppSidebarLayout";
import { cn } from "@/shell/lib/utils";
import { ThreadSidebar, WorkspaceMenu } from "@/shell/components/Sidebar";
import { SidebarInset } from "@/shell/components/ui/sidebar";
import { MenuItem, MenuSeparator } from "@/shell/components/ui/menu";
import { ComposerBanner } from "@/shell/components/chat/ComposerBanner";
import { RightPanelToggle } from "@/shell/components/chat/PanelLayoutControls";
import { ChatHeader } from "@/shell/components/chat/ChatHeader";
import { ChatComposer } from "@/shell/components/chat/ChatComposer";
import { Button } from "@/shell/components/ui/button";
import { ActionButton } from "@/shell/components/ui/action-button";
import { closeOpenPopups } from "@/shell/components/ui/open-popups";
import { TooltipProvider } from "@/shell/components/ui/tooltip";
import { LibraryDialog } from "./library";
import { Scorecard } from "./scorecard";
import { useVault } from "./vault";
import { flushVault, hasVault, stageVaultLedger } from "@/lib/vault-storage";
import { HistoryDialog } from "./history";
import { trackEdit, hasAccountAmounts } from "../lib/history";
import { Settings } from "./settings";
import { opensOnToday, usePreferences } from "./preferences";
import { useMediaQuery } from "@/shell/hooks/useMediaQuery";
import { mentionsClientLimit } from "@/lib/instructions";
import { useResizableWidth } from "@/shell/hooks/useResizableWidth";
import { RightPanelResizeHandle } from "@/shell/components/preview/RightPanelResizeHandle";
import { RightPanelSheet } from "@/shell/components/RightPanelSheet";
import {
  initial,
  load,
  save,
  parseStore,
  serializeStore,
  ask,
  previewDecision,
  planForLayout,
  duplicate,
  workspace,
  updateLedger,
  type Decision,
  type Workspace,
  type Store,
} from "../lib/tools";
import { MotionConfig, motion } from "motion/react";
import { type ProviderState } from "@/lib/providers";
import { useActiveModelLabel } from "@/shell/hooks/useCliCatalogs";
import { generate, GenerationError } from "../lib/generate";
import {
  layout,
  validate,
  allowedFor,
  blocks,
  isChatHandoff,
  type View,
} from "../lib/layout-language";
import { forecast } from "../lib/forecast";
import { spaces } from "../lib/ledger";
import { original, type Scenario } from "../lib/scenarios";
import { Context, type Notice } from "./context";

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
import { FinanceChat } from "./finance-chat";
import { Today } from "./today";
import { todayTools, TodayToolView, type TodayTool } from "./today-tools";
import { CashCalendar } from "./cash-calendar";
import { MobileTabs } from "./mobile-tabs";
import { androidViewBack, visitScreen } from "@/lib/mobile-back";
import { useFinanceChat } from "./use-finance-chat";
import { clearChats } from "@/lib/agent";
import { AgentReviews } from "./agent-reviews";
import {
  clearAgentReviews,
  reviewScope,
  type AgentReviewRequest,
} from "@/lib/agent-reviews";
import { ComposeDashboard } from "./compose-dashboard";
import {
  dashboardSuggestions,
  isDashboard,
  previousLayout,
} from "@/lib/dashboard-catalog";

type Modal = DecisionAction | "reset" | "delete" | null;

export default function WorkspaceApp({
  initialProviders,
}: {
  initialProviders: ProviderState;
}) {
  const phone = useSyncExternalStore(observePhone, getPhone, noPhone);
  return (
    <MotionConfig reducedMotion="user">
      <WorkspaceView
        key={phone.session ? "desktop" : "local"}
        initialProviders={phone.session?.current.providers ?? initialProviders}
        remote={phone.session}
        incoming={phone.phase === "incoming" || phone.phase === "waiting"}
        linkMessage={
          phone.deferred
            ? "Desktop updated. Close this editor to refresh. Concurrent edits may conflict."
            : phone.message
        }
        saving={phone.saving}
      />
    </MotionConfig>
  );
}

function WorkspaceView({
  initialProviders,
  remote,
  incoming,
  linkMessage,
  saving,
}: {
  initialProviders: ProviderState;
  remote?: PhoneSession;
  incoming: boolean;
  linkMessage?: string;
  saving?: boolean;
}) {
  const [providerState, setProviders] = useState(initialProviders);
  const vault = useVault();
  const modelLabel = useActiveModelLabel(providerState);
  const [sharing, setSharing] = useState(false);
  const devices =
    providerState.platform === "mobile" ||
    !!remote ||
    (typeof window !== "undefined" && !!window.whatIfDesktop);
  const deviceLabel = remote
    ? "Connected to desktop"
    : providerState.platform === "mobile"
      ? "Connect to desktop"
      : sharing
        ? "Manage phone"
        : "Connect phone";
  const [store, setStore] = useState(initial);
  const [ready, setReady] = useState(false);
  const [firstVisit, setFirstVisit] = useState(false);
  const [failed, setFailed] = useState(false);
  const [history, setHistory] = useState<Store[]>([]);
  // Keep a readable decision column alongside the sidebar on tablets.
  const sheet = useMediaQuery({ max: 1152 });
  const compact = useMediaQuery("max-md");
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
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
  // Today is the first view unless Settings say otherwise: the plan at a
  // glance, before any question.
  // Calendar shows the same plan as a month of days.
  const [home, setHome] = useState<"today" | "calendar" | TodayTool | null>(
    null,
  );
  const today = home !== null && home !== "calendar";
  const calendar = home === "calendar";
  const [panel, setPanel] = useState<
    | "history"
    | "scorecard"
    | "templates"
    | "backup"
    | "dashboard"
    | "createWorkspace"
    | "renameWorkspace"
    | null
  >(null);
  const [historyInitial, setHistoryInitial] = useState<string>();
  function openHistory(initial?: string) {
    cancel();
    setHistoryInitial(initial);
    setPanel("history");
  }
  function openScorecard() {
    cancel();
    setPanel("scorecard");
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
  // Outstanding client terms are UI state, never a speculative ledger write.
  // Dismissing an error or changing decisions must not re-enable the draft.
  const [paused, setPaused] = useState<string[]>([]);
  const [message, notify] = useState<Notice>("");
  const [generationError, setGenerationError] = useState<{
    message: string;
    prompt: string;
    dashboardOnly: boolean;
    analysis?: boolean;
  } | null>(null);
  const [palette, setPalette] = useState(false);
  const {
    preferences,
    change: changePreferences,
    restore,
  } = usePreferences(ready, notify);
  const [settings, openSettings] = useState<
    false | "General" | "Providers" | "Devices" | "Data and privacy"
  >(false);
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
  function top() {
    main.current?.scrollTo({ top: 0 });
    window.scrollTo({ top: 0 });
  }
  function dismiss() {
    chat.close();
    setReviews(false);
    setExpanded(false);
    setInspector(null);
    setDay(null);
    setReview(false);
    setModal(null);
    setQuestion("");
    notify("");
    top();
  }
  function cancel() {
    chat.stop();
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
    // A refreshed model list keeps the selection and any running request.
    const { active } = providerState;
    if (
      next.active.provider !== active.provider ||
      next.active.model !== active.model
    ) {
      cancel();
      chat.access(false);
    }
    setProviders(next);
  }
  // All panes share the proposed plan. Actions still target the saved decision.
  const shown = preview ?? t;
  const f = forecast(l, shown.plan),
    baseline = forecast(l, original(l));
  const personal = l.space === "Personal";
  const custom = isCustomWorkspace(store);
  const item = spaces[l.space].item;
  const ledgerName = accountName(store.Personal);
  const accountLabel = custom
    ? workspaceName(store) + " · " + ledgerName
    : ledgerName;
  const contentKey = l.space + ":" + accountId(w) + ":" + t.id;
  const chat = useFinanceChat(
    contentKey,
    !!remote,
    store,
    t,
    notify,
    providerState.active,
  );
  const [reviews, setReviews] = useState<false | true | AgentReviewRequest>(
    false,
  );
  function openChat() {
    cancel();
    setHome(null);
    chat.open();
    setExpanded(false);
    if (sheet) setInspector(false);
    top();
    if (!compact)
      requestAnimationFrame(() =>
        inputRef.current?.focus({ preventScroll: true }),
      );
  }
  function closeChat() {
    cancel();
    chat.close();
    top();
  }
  function openToday() {
    openTodayView("today");
  }
  function openTodayView(view: TodayTool | "today") {
    cancel();
    chat.close();
    setHome(view);
    top();
  }
  function openCalendar() {
    cancel();
    chat.close();
    setHome("calendar");
    top();
  }
  function openPlanView() {
    if (chat.active) closeChat();
    setHome(null);
    top();
  }
  // Only Android dispatches this event, after overlays and generation have
  // had first refusal. Track committed screens, never streaming previews.
  const screen = chat.active ? "ask" : (home ?? "plan");
  const screenScope = l.space + ":" + accountId(w);
  const trail = useRef<(typeof screen)[]>([]);
  useEffect(() => {
    trail.current = [];
  }, [screenScope]);
  useEffect(() => {
    if (!ready) return;
    // Commands can open a tool directly, bypassing its Today page.
    if (todayTools.some((tool) => tool.id === screen))
      visitScreen(trail.current, "today");
    visitScreen(trail.current, screen);
  }, [ready, screenScope, screen]);
  const goBack = useEffectEvent((event: Event) => {
    if (event.defaultPrevented || !event.cancelable) return;
    const previous = trail.current.at(-2);
    if (!previous) return;
    event.preventDefault();
    if (previous === "ask") openChat();
    else if (previous === "plan") openPlanView();
    else if (previous === "calendar") openCalendar();
    else openTodayView(previous);
  });
  useEffect(() => {
    window.addEventListener(androidViewBack, goBack);
    return () => window.removeEventListener(androidViewBack, goBack);
  }, []);
  // From Today the composer asks Ask Daykeel, as a starter question does.
  function askFromToday(q: string) {
    openChat();
    void send(q, false, undefined, true);
  }
  function confirmTerms() {
    setPaused((keys) => keys.filter((key) => key !== contentKey));
  }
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
        setStore(remote?.current.store ?? load(() => setFirstVisit(true)));
      } catch {
        setFailed(true);
        notify(
          "Couldn’t read your saved ledger. This session is temporary and your saved data is unchanged.",
        );
      }
      restore();
      setHome(opensOnToday() ? "today" : null);
      setReady(true);
    });
  }, [restore, remote]);
  useEffect(() => {
    if (incoming) queueMicrotask(() => openSettings("Devices"));
    if (linkMessage) queueMicrotask(() => notify(linkMessage));
  }, [incoming, linkMessage]);
  useEffect(() => {
    if (ready && !failed) {
      if (remote) {
        remote.edit(store);
        return;
      }
      let active = true;
      try {
        save(store);
        const publish = () => {
          if (active)
            window.whatIfDesktop?.publish({
              store: serializeStore(store),
              selection: providerState.active,
            });
        };
        if (hasVault())
          void flushVault().then(
            () => {
              if (hasVault()) publish();
            },
            () => void window.whatIfDesktop?.stop(),
          );
        else publish();
        return () => {
          active = false;
        };
      } catch {
        void window.whatIfDesktop?.stop();
        queueMicrotask(() => setFailed(true));
      }
    }
  }, [store, ready, failed, remote, providerState.active]);
  const receiveWrite = useEffectEvent(
    async ({ id, before, store: raw }: HostWrite) => {
      const host = window.whatIfDesktop;
      if (!host) return;
      if (
        !ready ||
        failed ||
        gesture.current ||
        request.current ||
        pending ||
        modal ||
        manager ||
        accountView ||
        panel ||
        serializeStore(store) !== before
      ) {
        host.resolveWrite(id, false);
        return;
      }
      let next: Store;
      try {
        next = parseStore(raw);
        if (hasVault()) await stageVaultLedger(serializeStore(next), false);
        else save(next);
      } catch {
        host.resolveWrite(id, false);
        return;
      }
      const changedWorkspace = workspaceId(next) !== workspaceId(store);
      if (
        changedWorkspace ||
        accountId(next[next.current]) !== accountId(w) ||
        next[next.current].active !== w.active
      )
        dismiss();
      setHistory((h) => (changedWorkspace ? [] : [...h.slice(-39), store]));
      setStore(next);
      host.resolveWrite(id, true, serializeStore(next));
    },
  );
  useEffect(() => {
    const host = window.whatIfDesktop;
    if (!host || !ready) return;
    const unwrite = host.onWrite((write) => receiveWrite(write));
    const unwatch = host.onStatus((view) => {
      setSharing(view.state !== "off");
      if (view.state === "pending") openSettings("Devices");
    });
    return () => {
      unwatch();
      unwrite();
    };
  }, [ready]);
  const editingOnPhone = useEffectEvent(
    () =>
      !!(
        modal ||
        panel ||
        pending ||
        manager ||
        accountView ||
        gesture.current
      ),
  );
  const receiveDesktop = useEffectEvent(
    (next: Store, providers: ProviderState, conflict: boolean) => {
      cancel();
      gesture.current = null;
      setHistory([]);
      setPending(null);
      setManager(null);
      setAccountView(null);
      setModal(null);
      setPanel(null);
      if (
        workspaceId(next) !== workspaceId(store) ||
        accountId(next[next.current]) !== accountId(w) ||
        next[next.current].active !== w.active
      )
        dismiss();
      setStore(next);
      setProviders(providers);
      if (conflict)
        notify(
          "Desktop changed or is busy. Your last mobile edit was not saved. Review the desktop version and try again.",
        );
    },
  );
  useEffect(() => {
    if (ready && remote)
      return remote.subscribe(
        ({ store, providers }, conflict) =>
          receiveDesktop(store, providers, conflict),
        () => editingOnPhone(),
      );
  }, [remote, ready]);
  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => notify(""), 5200);
      return () => clearTimeout(timer);
    }
  }, [message]);
  const cancelFromShortcut = useEffectEvent(cancel);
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
        setPalette(true);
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
          cancelFromShortcut();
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
    return commit({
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
  function edit(patch: Partial<Scenario>, view?: View) {
    const plan = { ...p, ...patch };
    if (
      p.offerBase &&
      (plan.personal?.paymentId !== p.personal?.paymentId ||
        (!t.code.includes(blocks.counter) &&
          patch.price !== undefined &&
          patch.price !== p.price))
    ) {
      delete plan.offerBase;
    }
    if (plan.personal && plan.price && !plan.personal.spendOn)
      plan.personal = { ...plan.personal, spendOn: firstDate(l.transactions) };
    if (p.locked && plan.purchase !== p.purchase) return false;
    const accepted = patch.early !== undefined && view === "split";
    const saved = update({
      plan: view ? planForLayout(plan, layout(view)) : plan,
      ...(view ? { code: layout(view) } : {}),
      ...(accepted ? { seen: l.revision } : {}),
    });
    if (view) top();
    return saved;
  }
  function tab(next: boolean) {
    setDay(null);
    setReview(next);
    setInspector(true);
  }
  function enterWorkspace(next: Store) {
    cancel();
    setStore(next);
    gesture.current = null;
    setHistory([]);
    dismiss();
  }
  function switchSpace(id: string) {
    const next = selectWorkspace(store, id);
    if (next !== store) enterWorkspace(next);
  }
  function newWorkspace() {
    cancel();
    setPanel("createWorkspace");
  }
  function renameCurrentWorkspace() {
    cancel();
    setPanel("renameWorkspace");
  }
  function undo() {
    cancel();
    if (history.length) {
      setStore(history.at(-1)!);
      setHistory(history.slice(0, -1));
      dismiss();
    }
  }
  async function send(
    q: string,
    dashboardOnly = false,
    excerpt?: string,
    inChat = chat.active,
    fromAsk = false,
  ) {
    q = q.trim();
    if (!q || waiting || request.current) return;
    const checkingLimit = !excerpt && mentionsClientLimit(q);
    if (checkingLimit)
      setPaused((keys) =>
        keys.includes(contentKey) ? keys : [...keys, contentKey],
      );
    if (providerState.platform === "offline") {
      notify(
        "Reconnect and reload to ask a question. Your financial controls still work offline.",
      );
      return;
    }
    if (
      providerState.platform === "mobile" &&
      !Object.keys(providerState.keys).length
    ) {
      openSettings("Providers");
      return;
    }
    if (providerState.platform === "mobile" && navigator.onLine === false) {
      notify(
        "You’re offline. Reconnect for AI layouts or keep editing this plan on device.",
      );
      return;
    }
    notify("");
    setGenerationError(null);
    const controller = new AbortController();
    let chatting = inChat;
    request.current = controller;
    try {
      setGeneration({ received: false, preview: null });
      if (inChat) {
        await chat.ask(q, controller.signal, excerpt);
        if (
          !excerpt &&
          request.current === controller &&
          !controller.signal.aborted
        )
          setQuestion((current) => (current.trim() === q ? "" : current));
        return;
      }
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
          if (dashboardOnly && !isDashboard(code)) return;
          if (code === lastCode) return;
          lastCode = code;
          setGeneration({ received: true, preview: next });
          if (next && !scrolled) {
            top();
            scrolled = true;
          }
        },
        dashboardOnly,
      );
      if (request.current !== controller || controller.signal.aborted) return;
      // Greetings and general questions get a reply in chat, not a layout.
      // The plan, its question and its saved answer stay as they were.
      if (isChatHandoff(response)) {
        // A plan opened from Ask Daykeel stays in Plan. Its copy keeps the
        // layout it started with, and pressing again won't ask again.
        if (fromAsk) {
          for (const made of asked.current.values())
            if (made.id === t.id && made.question === q) made.handoff = true;
          throw new GenerationError(
            "There’s no plan layout for this question. This copy keeps the current layout.",
          );
        }
        setGeneration({ received: false, preview: null });
        chatting = true;
        chat.open();
        await chat.ask(q, controller.signal);
        if (request.current === controller && !controller.signal.aborted)
          setQuestion((current) => (current.trim() === q ? "" : current));
        return;
      }
      const next = ask(t, q, response, l);
      if (dashboardOnly && next && !isDashboard(next.code)) {
        throw new GenerationError(
          "The provider returned a standard view. Try again to compose a dashboard. Your plan is unchanged.",
        );
      }
      if (!next) {
        const code = validate(response, previousLayout(t));
        setGenerationError({
          message:
            code && allowedFor(code, !!t.plan.personal)
              ? "I couldn’t apply those details safely. Check the date, currency or payment. Your previous plan is unchanged."
              : "That layout failed validation. Your previous view is safe.",
          prompt: q,
          dashboardOnly,
        });
        return;
      }
      // Committing an edit cancels pending generation. This one already finished.
      request.current = null;
      update(next, true);
      if (checkingLimit) confirmTerms();
      setQuestion((current) => (current.trim() === q ? "" : current));
      setDay(null);
      top();
    } catch (e) {
      if (!controller.signal.aborted)
        setGenerationError({
          prompt: q,
          dashboardOnly,
          analysis: !!excerpt,
          message:
            e instanceof GenerationError
              ? e.message
              : chatting
                ? "Couldn’t finish the reply. Your conversation and plan are unchanged."
                : "Couldn’t generate a layout. Your previous view is safe.",
        });
    } finally {
      if (request.current === controller) {
        chat.stop();
        request.current = null;
        setGeneration(null);
      }
    }
  }
  // "Open as a plan" turns a question from Ask Daykeel into a new decision,
  // then asks the layout model once that decision is the open one.
  const planned = useRef<{ id: string; question: string } | null>(null);
  // Copies made here this session, by the decision, plan and ledger the
  // answer came from. Any other decision is never reopened or regenerated.
  const asked = useRef(
    new Map<
      string,
      {
        scope: string;
        id: string;
        question: string;
        made: Decision;
        handoff?: boolean;
      }
    >(),
  );
  // Decision names hold 42 characters. Cut a long name at a word.
  const fit = (text: string) =>
    text.length > 42
      ? text
          .slice(0, 41)
          .replace(/\s+\S*$/, "")
          .replace(/[\s,.;:]+$/, "") + "…"
      : text;
  function openAsPlan(q: string) {
    q = q.trim();
    if (!q || waiting || request.current) return;
    const scope = l.space + ":" + accountId(w);
    const fingerprint = JSON.stringify(t.plan, (_, v) =>
      typeof v === "bigint" ? v.toString() : v,
    );
    const key = [scope, t.id, l.revision, fingerprint, q].join("\n");
    // This decision is already the copy for the question, or an earlier
    // answer on the same plan made one.
    const record =
      [...asked.current.values()].find(
        (made) =>
          made.scope === scope && made.id === t.id && made.question === q,
      ) ?? asked.current.get(key);
    const copy = record && w.tools.find((d) => d.id === record.id);
    if (record && copy?.question === q) {
      // Reopen it as it is once it shows this question. Ask for its layout
      // again only while nobody has changed it since.
      const shown = record.handoff || (copy.generated && copy.lastPrompt === q);
      if (shown || copy === record.made) {
        planned.current = shown ? null : { id: copy.id, question: q };
        select(copy);
        return;
      }
    }
    const next = duplicate(w, { ...t, question: q, seen: l.revision }, fit(q));
    if (!commit(next)) return;
    asked.current.set(key, {
      scope,
      id: next.active,
      question: q,
      made: next.tools.at(-1)!,
    });
    planned.current = { id: next.active, question: q };
    dismiss();
  }
  function keepTrial({ plan, code }: Pick<Decision, "plan" | "code">) {
    const source = workspace("Studio").tools[0];
    const next = duplicate(
      w,
      {
        ...source,
        seen: l.revision,
        plan,
        code,
        question: "Can I cover rent after buying the camera?",
      },
      "Camera and rent",
    );
    if (commit(next)) {
      setFirstVisit(false);
      setHome(null);
      dismiss();
    }
  }
  // A stress test from Ask Daykeel opens as a copy. The open decision keeps
  // its plan.
  function tryInCopy(patch: Partial<Scenario>, name: string) {
    if (waiting || request.current) return;
    const plan = { ...t.plan, ...patch };
    if (
      plan.offerBase &&
      plan.personal?.paymentId !== t.plan.personal?.paymentId
    )
      delete plan.offerBase;
    const next = duplicate(
      w,
      { ...t, plan: planForLayout(plan, t.code), seen: l.revision },
      fit(name),
    );
    if (commit(next)) dismiss();
  }
  const sendPlanned = useEffectEvent((q: string) => {
    void send(q, false, undefined, false, true);
  });
  useEffect(() => {
    const next = planned.current;
    if (!next || next.id !== t.id || chat.active) return;
    planned.current = null;
    sendPlanned(next.question);
  }, [t.id, chat.active]);
  const suggestions = isDashboard(shown.code)
    ? dashboardSuggestions(shown.code, personal)
    : shown.code.includes(blocks.counter)
      ? []
      : personal
        ? [
            "How much can I spend?",
            "What if my client pays 2 weeks late?",
            "Review subscriptions",
          ]
        : p.early > 0n
          ? [
              "Why this amount?",
              "What can I spend with that advance?",
              "Compare options",
              "Show timeline",
            ]
          : p.invoice <= 11
            ? [
                "Client pays 2 weeks late",
                "How much can I spend?",
                "Compare options",
              ]
            : p.locked
              ? [
                  "Why this amount?",
                  "Show invoice split",
                  "How much can I spend?",
                ]
              : [
                  "Rent can’t move. Options?",
                  "Keep the " + item.toLowerCase() + " date",
                  "How much can I spend?",
                ];
  const select = (d: Decision) => {
    if (chat.active) closeChat();
    setHome(null);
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
      return false;
    }
    const current = gesture.current?.store[l.space] ?? w;
    return commit(updateLedger(current, patch));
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
    notify({
      success:
        manager === "import"
          ? "Imported " +
            (rows.length - store.Personal.ledger.transactions.length) +
            (rows.length - store.Personal.ledger.transactions.length === 1
              ? " transaction"
              : " transactions") +
            " into " +
            accountLabel +
            "."
          : custom
            ? "Transactions updated."
            : "Personal ledger updated.",
    });
  }
  const selectedWorkspace = workspaceId(store);
  const workspaces = workspaceOptions(store);
  const navigation = {
    active: selectedWorkspace,
    name: workspaceName(store),
    items: workspaces,
    onChange: switchSpace,
    onCreate: newWorkspace,
    onRename: custom ? renameCurrentWorkspace : undefined,
  };
  function compose() {
    cancel();
    chat.close();
    setPanel("dashboard");
  }
  const decisionCommands: WorkspaceCommand[] = w.tools.map((d) => ({
    id: "decision-" + d.id,
    label: d.name,
    question: d.question,
    group: "Decision",
    icon: d.pinned ? Pin : MessageSquare,
    run: () => select(d),
  }));
  const commands: WorkspaceCommand[] = [
    {
      id: "today",
      label: "Today",
      icon: CalendarDays,
      run: openToday,
    },
    {
      id: "calendar",
      label: "Calendar",
      icon: CalendarRange,
      run: openCalendar,
    },
    {
      id: "scorecard",
      label: "Decision scorecard",
      icon: ClipboardCheck,
      run: openScorecard,
    },
    {
      id: "vault",
      label: vault.enabled ? "Lock vault" : "Encrypted vault",
      icon: LockKeyhole,
      run: vault.enabled ? vault.lock : () => openSettings("Data and privacy"),
    },
    ...todayTools.map((tool) => ({
      ...tool,
      group: "Planning tools",
      run: () => openTodayView(tool.id),
    })),
    {
      id: "finance-chat",
      label: "Ask Daykeel",
      icon: MessageSquare,
      run: openChat,
    },
    {
      id: "reviews",
      label: "Recurring reviews",
      icon: History,
      run: () => setReviews(true),
    },
    ...(devices
      ? [
          {
            id: "devices",
            label: deviceLabel,
            icon: Smartphone,
            run: () => openSettings("Devices"),
          },
        ]
      : []),
    {
      id: "dashboard",
      label: "Compose dashboard",
      icon: LayoutDashboard,
      run: compose,
    },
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
    ...decisionCommands,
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
      id: "new-workspace",
      label: "New workspace",
      icon: FolderPlus,
      run: newWorkspace,
    },
    ...(custom
      ? [
          {
            id: "rename-workspace",
            label: "Rename workspace",
            icon: Pencil,
            run: renameCurrentWorkspace,
          },
        ]
      : []),
    ...workspaces
      .filter(
        ({ value }) => value !== selectedWorkspace && value !== "Personal",
      )
      .map(({ value, label }) => ({
        id: "workspace-" + value,
        label: "Switch to " + label,
        group: "Workspace",
        icon: Folder,
        run: () => switchSpace(value),
      })),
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
          paired: !!remote,
          streaming: !!preview,
          draftPaused: waiting || paused.includes(contentKey),
          confirmTerms,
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
              copilot={chat.active}
              onChat={openChat}
              today={today && !chat.active}
              onToday={openToday}
              calendar={calendar && !chat.active}
              onCalendar={openCalendar}
              onScorecard={openScorecard}
              layoutStatus={
                remote
                  ? "Desktop linked"
                  : sharing
                    ? "Sharing active"
                    : providerState.platform === "offline"
                      ? "Offline"
                      : providerState.platform === "mobile" &&
                          !Object.keys(providerState.keys).length
                        ? "On device"
                        : "Live layouts"
              }
              workspace={w}
              preview={preview}
              onManage={manage}
              onAccounts={() => openAccounts()}
              navigation={navigation}
              onNew={() => setModal("new")}
              decisionCommands={decisionCommands}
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
              space={navigation.name}
              section={
                chat.active
                  ? "Ask Daykeel"
                  : calendar
                    ? "Calendar"
                    : today
                      ? "Today"
                      : "Plan"
              }
              title={t.name}
              workspaceMenu={
                compact && (home || chat.active) ? (
                  <WorkspaceMenu navigation={navigation} placement="header" />
                ) : null
              }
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
                  <MenuItem onClick={openScorecard}>
                    <ClipboardCheck /> Decision scorecard
                  </MenuItem>
                  <MenuItem onClick={() => openHistory("approve")}>
                    <ShieldCheck />
                    {t.origin ? "Adopt scenario" : "Approve plan"}
                  </MenuItem>
                  <MenuItem onClick={() => openLibrary("templates")}>
                    <PanelsTopLeft />
                    Decision templates
                  </MenuItem>
                  <MenuItem onClick={() => setPalette(true)}>
                    <Search /> All commands
                  </MenuItem>
                  {vault.enabled && (
                    <MenuItem onClick={vault.lock}>
                      <LockKeyhole /> Lock vault
                    </MenuItem>
                  )}
                  {compact && !!history.length && (
                    <MenuItem onClick={() => openSettings("General")}>
                      <SettingsIcon /> Settings
                    </MenuItem>
                  )}
                  {compact && sharing && (
                    <MenuItem onClick={() => openSettings("Devices")}>
                      <Smartphone /> Manage phone connection
                    </MenuItem>
                  )}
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
                variant={chat.active ? "secondary" : "ghost"}
                size="xs"
                className="max-md:hidden"
                aria-label={chat.active ? "Return to decision" : "Ask Daykeel"}
                onClick={chat.active ? closeChat : openChat}
                hint={
                  chat.active ? "Return to decision" : "Ask about your finances"
                }
              >
                {chat.active ? <PanelsTopLeft /> : <MessageSquare />}
                <span>{chat.active ? "Plan" : "Ask"}</span>
              </ActionButton>
              <ActionButton
                variant="ghost-muted"
                size="icon-sm"
                aria-label="Undo"
                className={!history.length ? "max-md:hidden" : undefined}
                disabled={!history.length}
                onClick={undo}
              >
                <Undo2 />
              </ActionButton>
              <ActionButton
                className="hidden md:inline-flex"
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
                    ? "hidden md:inline-flex text-warning-foreground"
                    : "hidden md:inline-flex"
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
                className="max-md:hidden"
                onClick={() => tab(true)}
              >
                <GitCompareArrows />
                <span className="hidden sm:inline">Compare</span>
              </ActionButton>
              {sharing && !compact && (
                <ActionButton
                  size="xs"
                  variant="ghost"
                  aria-label="Manage phone connection"
                  hint="Manage phone connection"
                  onClick={() => openSettings("Devices")}
                >
                  <Smartphone className="text-mint" />
                </ActionButton>
              )}
              {(!compact || (!home && !chat.active)) && (
                <RightPanelToggle open={opened} onChange={setInspector} />
              )}
              <ActionButton
                aria-label="Open settings"
                hint="Settings"
                onClick={() => openSettings("General")}
                className={
                  history.length && !home && !chat.active
                    ? "hidden"
                    : "size-11 md:hidden"
                }
              >
                <SettingsIcon />
              </ActionButton>
            </ChatHeader>
            <motion.div
              layoutScroll
              data-work-scroll=""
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
                data-overview={
                  home === "today" && !chat.active && !preview ? "" : undefined
                }
              >
                <AgentReviews
                  key={contentKey}
                  paired={!!remote}
                  open={!!reviews}
                  onOpenChange={(open) => setReviews(open)}
                  requested={typeof reviews === "object" ? reviews : null}
                  onAsk={(q) => {
                    openChat();
                    void send(q, false, undefined, true);
                  }}
                />
                <motion.div
                  // Switching views eases the new one in.
                  key={
                    chat.active ? "ask" : preview ? "plan" : (home ?? "plan")
                  }
                  initial={reduceMotion ? false : { opacity: 0.55, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: reduceMotion ? 0 : 0.16,
                    ease: "easeOut",
                  }}
                >
                  {chat.active ? (
                    <FinanceChat
                      chat={chat}
                      paired={!!remote}
                      model={modelLabel}
                      review={(request) => setReviews(request ?? true)}
                      explain={(excerpt) => {
                        if (chat.latest)
                          void send(chat.latest.question, false, excerpt);
                      }}
                      openPlan={openAsPlan}
                      ask={(q) => void send(q)}
                      tryCopy={tryInCopy}
                    />
                  ) : home === "today" && !preview ? (
                    <Today
                      newWorkspace={newWorkspace}
                      welcome={firstVisit && !remote}
                      dismissWelcome={() => setFirstVisit(false)}
                      keepTrial={
                        l.space === "Studio" &&
                        !remote &&
                        !failed &&
                        l.revision === 0
                          ? keepTrial
                          : undefined
                      }
                      openTool={openTodayView}
                      ask={askFromToday}
                      openPlan={openPlanView}
                      openCalendar={openCalendar}
                      openScorecard={openScorecard}
                    />
                  ) : calendar && !preview ? (
                    <CashCalendar openPlan={openPlanView} tryCopy={tryInCopy} />
                  ) : home &&
                    home !== "today" &&
                    home !== "calendar" &&
                    !preview ? (
                    <TodayToolView tool={home} back={openToday} top={top} />
                  ) : (
                    <Surface />
                  )}
                </motion.div>
              </article>
            </motion.div>
            {/* On a phone Today and Calendar give the composer's room to the
                content: the Ask tab is one tap away. */}
            <div
              className={cn(
                "contents",
                home && !chat.active && "max-md:hidden",
              )}
            >
              <ChatComposer
                chat={chat.active || home !== null}
                sharingTotals={chat.auto}
                t={t}
                w={w}
                providerState={providerState}
                inputRef={inputRef}
                onProviderChange={changeProvider}
                onProviders={() => openSettings("Providers")}
                onCompose={compose}
                suggestions={
                  preferences.suggestions && !(home && !chat.active)
                    ? chat.active
                      ? chat.suggested()
                      : suggestions
                    : []
                }
                enterToSend={preferences.enterToSend}
                voiceAutoSend={preferences.voiceAutoSend}
                onNew={() => setModal("new")}
                value={question}
                change={changeQuestion}
                waiting={waiting}
                streamProgress={
                  generation
                    ? {
                        received: chat.active
                          ? !!chat.draft?.text
                          : generation.received,
                        blocks: readyBlocks,
                        chat: chat.active,
                      }
                    : undefined
                }
                onStop={cancel}
                onDevices={devices ? () => openSettings("Devices") : undefined}
                deviceLabel={deviceLabel}
                saving={saving}
                onCommands={() => setPalette(true)}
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
                  generationError && !generationError.analysis
                    ? () =>
                        send(
                          generationError.prompt,
                          generationError.dashboardOnly,
                        )
                    : undefined
                }
                send={
                  home && !chat.active ? (q: string) => askFromToday(q) : send
                }
                select={select}
                manage={manage}
                add={() => setModal("bill")}
                edit={() => tab(false)}
              />
            </div>
            {/* On phones the composer is hidden outside Plan and Ask. Keep
                approval feedback and storage warnings visible above the tabs. */}
            {home && !chat.active && (message || failed) && (
              <ComposerBanner.Root
                detached
                role="status"
                variant={typeof message === "string" ? "warning" : "success"}
                className="mx-3 mb-2 shrink-0 md:hidden"
              >
                <ComposerBanner.Row>
                  <ComposerBanner.Icon>
                    {typeof message === "string" ? (
                      <CircleAlert />
                    ) : (
                      <CircleCheck className="text-success-foreground" />
                    )}
                  </ComposerBanner.Icon>
                  <ComposerBanner.Content className="max-h-24 overflow-y-auto wrap-anywhere">
                    {message
                      ? typeof message === "string"
                        ? message
                        : message.success
                      : "Local storage unavailable. Changes are temporary."}
                  </ComposerBanner.Content>
                  {message && (
                    <ComposerBanner.Actions>
                      <ComposerBanner.Dismiss
                        aria-label="Dismiss message"
                        onClick={() => notify("")}
                      />
                    </ComposerBanner.Actions>
                  )}
                </ComposerBanner.Row>
              </ComposerBanner.Root>
            )}
            <MobileTabs
              active={
                chat.active
                  ? "ask"
                  : today
                    ? "today"
                    : calendar
                      ? "calendar"
                      : "plan"
              }
              go={(to) => {
                if (to === "today") openToday();
                else if (to === "calendar") openCalendar();
                else if (to === "ask") {
                  if (!chat.active) openChat();
                } else openPlanView();
              }}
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
            key={settings}
            state={providerState}
            storageFailed={failed}
            initialCategory={settings === "General" ? undefined : settings}
            onProviders={changeProvider}
            onClose={() => openSettings(false)}
          />
        )}
        {panel === "dashboard" && (
          <ComposeDashboard
            close={() => setPanel(null)}
            initial={question}
            submit={(q) => {
              changeQuestion(q);
              void send(q, true);
            }}
          />
        )}
        {(panel === "createWorkspace" || panel === "renameWorkspace") && (
          <WorkspaceDialog
            book={store}
            mode={panel === "createWorkspace" ? "create" : "rename"}
            onClose={() => setPanel(null)}
            onSave={(next) => {
              if (panel === "createWorkspace") {
                enterWorkspace(next);
                setHome("today");
                setFirstVisit(false);
              } else if (!commitStore(next)) return;
              setPanel(null);
            }}
          />
        )}
        {(panel === "templates" || panel === "backup") && (
          <LibraryDialog
            mode={panel}
            onClose={() => setPanel(null)}
            onRestore={async (next) => {
              if (remote) {
                notify("Restore a backup on the desktop.");
                return false;
              }
              try {
                if (hasVault())
                  await stageVaultLedger(serializeStore(next), true);
                else save(next);
              } catch {
                return false;
              }
              setFailed(false);
              try {
                clearChats();
                clearAgentReviews();
              } catch {
                notify(
                  "Couldn’t clear saved conversations and review schedules.",
                );
              }
              const ok = commitStore(next, true, true);
              if (ok) dismiss();
              return ok;
            }}
            onCommit={(next) => {
              const ok = commitStore(next);
              if (ok && next[store.current].active !== w.active) {
                setHome(null);
                dismiss();
              }
              return ok;
            }}
          />
        )}
        {panel === "scorecard" && (
          <Scorecard
            workspace={w}
            onUpdate={(next) => commit(next)}
            onClose={() => setPanel(null)}
            onSelect={(id) => {
              setPanel(null);
              const decision = w.tools.find((item) => item.id === id);
              if (decision) select(decision);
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
        {palette && (
          <CommandPalette
            commands={commands}
            onClose={() => setPalette(false)}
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
                      Review transactions before adding them to {accountLabel}.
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
                  accountName={accountLabel}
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
                    ? "Reset " + (personal ? accountLabel : l.space) + "?"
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
                    const accepted = commit(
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
                    if (accepted && !remote) {
                      try {
                        const scope = l.space + ":" + accountId(w) + ":";
                        clearChats(
                          modal === "reset" ? scope : scope + target.id,
                        );
                        if (modal === "reset")
                          clearAgentReviews(reviewScope(l));
                      } catch {
                        notify("Couldn’t remove the local conversation.");
                      }
                    }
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
            <DecisionDialog
              action={modal}
              target={target}
              current={w}
              close={() => setModal(null)}
              start={(source, name) => {
                if (!commit(duplicate(w, source, name))) return;
                setHome(null);
                dismiss();
              }}
              rename={(name) => {
                if (name !== target.name) {
                  commit({
                    ...w,
                    tools: w.tools.map((d) =>
                      d.id === target.id ? { ...d, name } : d,
                    ),
                  });
                }
                setModal(null);
              }}
              addBill={() => {
                if (!commit(updateLedger(w, { renewal: true }))) return;
                dismiss();
                requestAnimationFrame(() => {
                  main.current
                    ?.querySelector<HTMLElement>("[data-offer-review]")
                    ?.focus({ preventScroll: true });
                });
              }}
            />
          )
        )}
      </Context.Provider>
    </TooltipProvider>
  );
}
