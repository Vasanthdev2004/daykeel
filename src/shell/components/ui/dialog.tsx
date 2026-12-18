/* T3 Tools Inc. @ 0cf50e1. MIT, see LICENSE.shell. */
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useRender } from "@base-ui/react/use-render";
import { XIcon } from "lucide-react";
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  use,
  useRef,
  useState,
} from "react";
import { cn } from "@/shell/lib/utils";
import {
  Button,
  type ButtonSize,
  type ButtonVariant,
} from "@/shell/components/ui/button";
import {
  DIALOG_BACKDROP_CLASS,
  DIALOG_MOBILE_SHEET_CLASS,
  DIALOG_POPUP_CLASS,
} from "@/shell/components/ui/dialog-styles";

const ControlledOpenContext = createContext<boolean | undefined>(undefined);
const DialogOpenerContext = createContext<HTMLElement | null>(null);

function captureDialogOpener(doc: Document | undefined): HTMLElement | null {
  const active = doc?.activeElement;
  return active instanceof HTMLElement && active !== doc?.body ? active : null;
}

function RetainedWhileClosed({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  const controlledOpen = use(ControlledOpenContext);
  const isOpen = open && controlledOpen !== false;
  const [retained, setRetained] = useState(children);
  if (isOpen && retained !== children) {
    setRetained(children);
  }
  return isOpen ? children : retained;
}

function renderRetainedPopup(
  props: ComponentProps<"div">,
  state: { open: boolean },
) {
  return (
    <div {...props}>
      <RetainedWhileClosed open={state.open}>
        {props.children}
      </RetainedWhileClosed>
    </div>
  );
}

function Dialog<Payload>(props: DialogPrimitive.Root.Props<Payload>) {
  const ownerDoc = typeof document !== "undefined" ? document : undefined;
  const isOpen = props.open === true;
  const [prevOpen, setPrevOpen] = useState(isOpen);
  // Capture before commit so child autoFocus doesn't overwrite Base UI's return-focus target.
  const [opener, setOpener] = useState<HTMLElement | null>(() =>
    isOpen ? captureDialogOpener(ownerDoc) : null,
  );
  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    if (isOpen) {
      setOpener(captureDialogOpener(ownerDoc));
    }
  }
  return (
    <ControlledOpenContext value={props.open}>
      <DialogOpenerContext value={opener}>
        <DialogPrimitive.Root {...props} />
      </DialogOpenerContext>
    </ControlledOpenContext>
  );
}

function useDialogActionInitialFocus() {
  const popupRef = useRef<HTMLDivElement>(null);
  const initialFocus = (openType: string) => {
    // Match Base UI: touch opens focus the popup to avoid opening the virtual keyboard.
    if (openType === "touch") return popupRef.current;
    return (
      popupRef.current?.querySelector<HTMLElement>(
        '[data-slot="dialog-action"]:not(:disabled):not([aria-disabled="true"])',
      ) ?? true
    );
  };
  return { popupRef, initialFocus };
}

function DialogPortal(props: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal {...props} />;
}

function DialogTrigger(props: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogClose(props: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogBackdrop({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      forceRender
      className={cn(DIALOG_BACKDROP_CLASS, className)}
      data-slot="dialog-backdrop"
      {...props}
    />
  );
}

function DialogViewport({
  className,
  ...props
}: DialogPrimitive.Viewport.Props) {
  return (
    <DialogPrimitive.Viewport
      className={cn(
        "fixed inset-0 z-50 grid grid-rows-[1fr_auto_1fr] justify-items-center p-4 ",
        className,
      )}
      data-slot="dialog-viewport"
      {...props}
    />
  );
}

function DialogPopup({
  className,
  children,
  showCloseButton = true,
  closeButtonSize = "icon",
  bottomStickOnMobile = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean;
  closeButtonSize?: ButtonSize;
  bottomStickOnMobile?: boolean;
}) {
  const opener = use(DialogOpenerContext);
  const { popupRef, initialFocus } = useDialogActionInitialFocus();
  const fallbackFinalFocus: DialogPrimitive.Popup.Props["finalFocus"] = () => {
    const popup = popupRef.current;
    const ownerDoc = popup?.ownerDocument ?? document;
    const active = ownerDoc.activeElement;
    // A function makes finalFocus explicit, which drops Base UI's check that focus has not
    // already moved elsewhere; preserve that check for the default fallback.
    if (active && active !== ownerDoc.body && !popup?.contains(active)) {
      return false;
    }
    return opener?.isConnected && !popup?.contains(opener) ? opener : null;
  };
  const popup = useRender({
    ref: popupRef,
    render: (
      <DialogPrimitive.Popup
        className={cn(
          DIALOG_POPUP_CLASS,
          "row-start-2 text-popover-foreground",
          "max-h-full max-w-lg",
          bottomStickOnMobile && DIALOG_MOBILE_SHEET_CLASS,
          className,
        )}
        data-slot="dialog-popup"
        initialFocus={initialFocus}
        finalFocus={fallbackFinalFocus}
        render={renderRetainedPopup}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            aria-label={"Close"}
            className="absolute end-2 top-2"
            render={<Button size={closeButtonSize} variant="ghost" />}
          >
            <XIcon />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    ),
  });

  return (
    <DialogPortal>
      <DialogBackdrop />
      <DialogViewport
        className={
          bottomStickOnMobile
            ? "max-sm:grid-rows-[1fr_auto] max-sm:p-0 max-sm:pt-12"
            : undefined
        }
      >
        {popup}
      </DialogViewport>
    </DialogPortal>
  );
}
type DialogActionProps = Omit<
  React.ComponentProps<typeof Button>,
  "variant"
> & {
  variant?: Exclude<ButtonVariant, `${string}destructive${string}`>;
};

function DialogAction(props: DialogActionProps) {
  return <Button data-slot="dialog-action" {...props} />;
}

function DialogFooter({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & {
  variant?: "default" | "bare";
}) {
  return (
    <div
      className={cn(
        "flex flex-col-reverse gap-2 px-6 sm:flex-row sm:flex-wrap sm:justify-end sm:rounded-b-[calc(var(--radius-2xl)-1px)]",
        variant === "default" && "border-t bg-muted/72 py-4",
        variant === "bare" && "py-4",
        className,
      )}
      data-slot="dialog-footer"
      {...props}
    />
  );
}
function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 p-6 in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pb-3 max-sm:pb-4",
        className,
      )}
      data-slot="dialog-header"
      {...props}
    />
  );
}
function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      className={cn(
        "wrap-anywhere font-semibold text-xl leading-snug",
        className,
      )}
      data-slot="dialog-title"
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      className={cn("text-muted-foreground text-sm", className)}
      data-slot="dialog-description"
      {...props}
    />
  );
}
export {
  Dialog,
  DialogPopup,
  DialogBackdrop,
  DialogTitle,
  DialogHeader,
  DialogFooter,
  DialogAction,
  useDialogActionInitialFocus,
  DialogDescription,
  DialogTrigger,
  DialogClose,
  ControlledOpenContext,
  renderRetainedPopup,
};
