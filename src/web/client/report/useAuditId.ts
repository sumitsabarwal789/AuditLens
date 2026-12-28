// The ID of the audit on screen is in the address, after the #, so the back button and reloading work.
import { useSyncExternalStore } from "react";

export function useAuditId(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash.slice(1));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}
