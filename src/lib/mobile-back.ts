export const androidViewBack = "daykeel:android-view-back";

// Keep only the path to this screen. Revisiting a tab (including via Back)
// unwinds the trail instead of creating a loop between the last two tabs.
export function visitScreen<T>(trail: T[], screen: T) {
  const index = trail.indexOf(screen);
  if (index < 0) trail.push(screen);
  else trail.length = index + 1;
}
