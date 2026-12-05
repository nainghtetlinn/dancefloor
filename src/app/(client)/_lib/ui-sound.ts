export const UI_SWITCH_TRIGGER_SELECTOR =
  '[role="switch"], [data-slot="switch"]';

export const UI_CLICK_TRIGGER_SELECTOR = `${UI_SWITCH_TRIGGER_SELECTOR}, button, [role="button"], [data-slot="button"], a[href]`;

export const UI_OPEN_DIALOG_SELECTOR =
  '[data-slot="dialog-content"][data-open]';

/**
 * Returns true when the current route is `/pose-test` or a nested route under it.
 */
export function isPoseTestPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return pathname === "/pose-test" || pathname.startsWith("/pose-test/");
}

/**
 * Computes the linear gain (0..1) for UI sound effects, or `null` when muted/silent.
 */
export function resolveUiSfxVolume(
  sfxVolume: number,
  muted: boolean,
): number | null {
  if (muted || !Number.isFinite(sfxVolume) || sfxVolume <= 0) {
    return null;
  }
  return Math.min(1, sfxVolume / 100);
}

/**
 * Returns true when a clicked trigger element is disabled and should not emit UI sound.
 */
export function isDisabledTrigger(element: Element): boolean {
  return (
    element.matches(":disabled") ||
    element.getAttribute("aria-disabled") === "true" ||
    element.hasAttribute("data-disabled")
  );
}
