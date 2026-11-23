"use client";

import { useSyncExternalStore } from "react";
import type { TakeEditorSession } from "./take-editor-session";

export function useTakeEditorSession(session: TakeEditorSession | null) {
  useSyncExternalStore(
    (cb) => (session ? session.subscribe(cb) : () => {}),
    () => session?.version ?? 0,
    () => session?.version ?? 0,
  );
  return session;
}
