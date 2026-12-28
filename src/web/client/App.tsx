// The whole page: the form, the audit on screen and the list of earlier audits.
import { useCallback, useEffect, useRef, useState } from "react";
import type { AuditSummary } from "../apiTypes.js";
import { getAudits, startAudit } from "./api.js";
import { EarlierAudits } from "./EarlierAudits.js";
import { Report } from "./Report.js";
import { StartForm } from "./StartForm.js";
import { useAudit } from "./useAudit.js";
import { useAuditId } from "./useAuditId.js";

export function App() {
  const id = useAuditId();
  const [audits, setAudits] = useState<AuditSummary[]>();
  const [startError, setStartError] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const loadAudits = useCallback(() => {
    // If the server cannot be reached, the report says so. Keep the list as it was.
    getAudits().then(setAudits, () => setAudits((current) => current ?? []));
  }, []);
  useEffect(loadAudits, [loadAudits]);
  const { audit, error } = useAudit(id, loadAudits);

  // Without an audit in the address, show the newest. Replacing the address keeps the back button useful.
  const newestId = audits?.[0]?.id;
  useEffect(() => {
    if (!id && newestId) window.location.replace(`#${newestId}`);
  }, [id, newestId]);

  /** Returns whether the audit was started. */
  async function start(url: string): Promise<boolean> {
    setStartError("");
    setIsStarting(true);
    try {
      window.location.hash = (await startAudit(url)).id;
      return true;
    } catch (reason) {
      setStartError(reason instanceof Error ? reason.message : String(reason));
      input.current?.focus();
      return false;
    } finally {
      setIsStarting(false);
    }
  }

  return (
    <>
      <header className="top">
        <h1>AuditLens</h1>
        <StartForm inputRef={input} error={startError} isStarting={isStarting} onStart={start} />
      </header>
      <div className="columns">
        <main>
          {!id && audits?.length === 0 && (
            <p id="empty">
              Paste the address of a public page to test its speed, accessibility, SEO and links. It
              takes one to two minutes.
            </p>
          )}
          {id && (audit || error) && (
            <Report audit={audit} error={error} isStarting={isStarting} onStart={start} />
          )}
        </main>
        {audits && audits.length > 0 && <EarlierAudits audits={audits} currentId={id} />}
      </div>
    </>
  );
}
