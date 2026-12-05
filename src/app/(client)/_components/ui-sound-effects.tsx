"use client";

import { useEffect } from "react";
import { click8bitSound } from "@/lib/sound/click-8bit";
import { playSound } from "@/lib/sound/sound-engine";
import { switch005Sound } from "@/lib/sound/switch-005";
import { toggle002Sound } from "@/lib/sound/toggle-002";
import { useSettingsStore } from "@/stores/useSettingsStore";
import {
  isDisabledTrigger,
  isPoseTestPath,
  resolveUiSfxVolume,
  UI_CLICK_TRIGGER_SELECTOR,
  UI_OPEN_DIALOG_SELECTOR,
  UI_SWITCH_TRIGGER_SELECTOR,
} from "../_lib/ui-sound";

function playUiSound(dataUri: string) {
  const { sfxVolume, muted } = useSettingsStore.getState();
  const volume = resolveUiSfxVolume(sfxVolume, muted);
  if (volume === null) return;

  void playSound(dataUri, { volume }).catch(() => {
    // Ignore audio playback errors (e.g., restricted/unsupported AudioContext).
  });
}

function collectMatchingElements(node: Node, selector: string): Element[] {
  if (!(node instanceof Element)) return [];
  const matches: Element[] = [];
  if (node.matches(selector)) {
    matches.push(node);
  }
  matches.push(...node.querySelectorAll(selector));
  return matches;
}

/**
 * Plays UI sound effects across `(client)` routes (excluding `/pose-test`),
 * respecting `sfxVolume` and `muted`:
 * - `switch-005` on toggle switch clicks
 * - `click-8bit` on button/link clicks
 * - `toggle-002` when a dialog opens
 */
export function UiSoundEffects() {
  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (isPoseTestPath(window.location.pathname)) return;
      if (!(event.target instanceof Element)) return;

      const trigger = event.target.closest(UI_CLICK_TRIGGER_SELECTOR);
      if (
        !trigger ||
        isDisabledTrigger(trigger) ||
        trigger.closest("[data-no-ui-sound]")
      ) {
        return;
      }

      const soundUri = trigger.matches(UI_SWITCH_TRIGGER_SELECTOR)
        ? switch005Sound.dataUri
        : click8bitSound.dataUri;

      playUiSound(soundUri);
    };

    const openDialogs = new WeakSet<Element>();
    for (const dialog of document.querySelectorAll(UI_OPEN_DIALOG_SELECTOR)) {
      openDialogs.add(dialog);
    }

    const handleDialogOpen = (dialog: Element) => {
      if (
        isPoseTestPath(window.location.pathname) ||
        openDialogs.has(dialog) ||
        dialog.closest("[data-no-ui-sound]")
      ) {
        return;
      }
      openDialogs.add(dialog);
      playUiSound(toggle002Sound.dataUri);
    };

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "childList") {
          for (const node of mutation.addedNodes) {
            for (const dialog of collectMatchingElements(
              node,
              UI_OPEN_DIALOG_SELECTOR,
            )) {
              handleDialogOpen(dialog);
            }
          }
          for (const node of mutation.removedNodes) {
            for (const dialog of collectMatchingElements(
              node,
              '[data-slot="dialog-content"]',
            )) {
              openDialogs.delete(dialog);
            }
          }
        } else if (
          mutation.type === "attributes" &&
          mutation.target instanceof Element &&
          mutation.target.matches('[data-slot="dialog-content"]')
        ) {
          if (mutation.target.hasAttribute("data-open")) {
            handleDialogOpen(mutation.target);
          } else {
            openDialogs.delete(mutation.target);
          }
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-open"],
    });

    document.addEventListener("click", handleClick, { capture: true });
    return () => {
      observer.disconnect();
      document.removeEventListener("click", handleClick, { capture: true });
    };
  }, []);

  return null;
}
