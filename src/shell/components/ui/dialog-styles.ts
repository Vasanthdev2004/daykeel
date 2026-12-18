/* T3 Tools Inc. @ 0cf50e1. MIT, see LICENSE.shell. */
const DIALOG_BACKDROP_BASE_CLASS =
  "fixed inset-0 z-50 transition-all duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0";

const DIALOG_BACKDROP_CLASS = `dialog-backdrop ${DIALOG_BACKDROP_BASE_CLASS}`;

// Placement only, without the open and close motion.
const DIALOG_POPUP_LAYOUT_CLASS =
  "relative flex min-h-0 w-full min-w-0 flex-col outline-none";

const DIALOG_POPUP_BASE_CLASS = `-translate-y-[calc(1.25rem*var(--nested-dialogs))] ${DIALOG_POPUP_LAYOUT_CLASS} scale-[calc(1-0.1*var(--nested-dialogs))] opacity-[calc(1-0.1*var(--nested-dialogs))] transition-[scale,opacity,translate] duration-200 ease-in-out will-change-transform data-nested:data-ending-style:translate-y-8 data-nested:data-starting-style:translate-y-8 data-nested-dialog-open:origin-top data-ending-style:scale-98 data-starting-style:scale-98 data-ending-style:opacity-0 data-starting-style:opacity-0`;

const DIALOG_SURFACE_CLASS = "dialog-glass rounded-2xl border";
const DIALOG_POPUP_CLASS = `${DIALOG_SURFACE_CLASS} ${DIALOG_POPUP_BASE_CLASS}`;

const DIALOG_MOBILE_SHEET_CLASS =
  "max-sm:max-w-none max-sm:rounded-none max-sm:border-x-0 max-sm:border-t max-sm:border-b-0 max-sm:opacity-[calc(1-min(var(--nested-dialogs),1))] max-sm:data-ending-style:translate-y-4 max-sm:data-starting-style:translate-y-4";

export {
  DIALOG_BACKDROP_CLASS,
  DIALOG_MOBILE_SHEET_CLASS,
  DIALOG_POPUP_CLASS,
  DIALOG_POPUP_LAYOUT_CLASS,
  DIALOG_SURFACE_CLASS,
};
