/* Adapted from apps/web/src/components/ui/sidebarState.ts @ 0cf50e1. MIT, see LICENSE.shell. */
export type ResponsiveSidebarState = "expanded" | "collapsed";

export function resolveSidebarState(input: {
  isMobile: boolean;
  open: boolean;
  openMobile: boolean;
}): ResponsiveSidebarState {
  return (input.isMobile ? input.openMobile : input.open)
    ? "expanded"
    : "collapsed";
}
