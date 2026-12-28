// Loads an audit, and keeps loading it until it is done.
import { useEffect, useState } from "react";
import type { AuditDetails } from "../apiTypes.js";
import { ApiError, getAudit } from "./api.js";
import { isWaiting } from "./format.js";

const POLL_MS = 1500;

interface State {
  audit?: AuditDetails;
  error?: string;
}

/** `onLoad` must stay the same function between renders. */
export function useAudit(id: string, onLoad: () => void): State {
  const [state, setState] = useState<State>({});

  useEffect(() => {
    if (!id) return;
    let isCurrent = true; // false once another audit is on screen, so that late answers are ignored
    let timer: number | undefined;

    async function load() {
      try {
        const audit = await getAudit(id);
        if (!isCurrent) return;
        setState({ audit });
        onLoad();
        if (isWaiting(audit)) timer = window.setTimeout(load, POLL_MS);
      } catch (error) {
        if (!isCurrent) return;
        if (error instanceof ApiError && error.status === 404) {
          setState({ error: "This audit does not exist." });
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        setState(({ audit }) => ({ audit, error: message }));
        timer = window.setTimeout(load, POLL_MS); // the server may only be restarting
      }
    }

    load();
    return () => {
      isCurrent = false;
      window.clearTimeout(timer);
    };
  }, [id, onLoad]);

  return state;
}
