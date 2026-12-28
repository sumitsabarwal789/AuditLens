// Loads an audit, and keeps loading it until it is done.
import { useEffect, useState } from "react";
import type { AuditDetails } from "../../apiTypes.js";
import { ApiError, getAudit } from "../shared/api.js";
import { isWaiting } from "../shared/format.js";

const POLL_MS = 1500;

interface State {
  audit?: AuditDetails;
  error?: string;
}

/** Tries again when `email`, the person who is logged in, changes. `onLoad` must stay the same. */
export function useAudit(id: string, email: string | undefined, onLoad: () => void): State {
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
        const status = error instanceof ApiError ? error.status : undefined;
        if (status === 404 || status === 401) {
          setState({
            error: status === 404 ? "This audit does not exist." : "Log in to see this audit.",
          });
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
  }, [id, email, onLoad]);

  return state;
}
