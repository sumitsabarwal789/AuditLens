// Shows the landing page, or an audit when the address has one.
import { useCallback, useEffect, useRef, useState } from "react";
import type { AuditSummary } from "../apiTypes.js";
import { getAudits, startAudit } from "./api.js";
import { EarlierAudits } from "./EarlierAudits.js";
import { Landing } from "./Landing.js";
import { Report } from "./Report.js";
import { StartForm } from "./StartForm.js";
import { ThemeToggle } from "./ThemeToggle.js";
import { useAudit } from "./useAudit.js";
import { useAuditId } from "./useAuditId.js";
import { useTheme } from "./useTheme.js";

export function App() {
  const id = useAuditId();
  const [theme, toggleTheme] = useTheme();
  const [audits, setAudits] = useState<AuditSummary[]>([]);
  const [startError, setStartError] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const loadAudits = useCallback(() => {
    // If the server cannot be reached, keep the list as it was. The report or the form says so.
    getAudits().then(setAudits, () => {});
  }, []);
  useEffect(loadAudits, [loadAudits]);
  const { audit, error } = useAudit(id, loadAudits);

  // An audit opens at the top, also when it was started further down the landing page.
  useEffect(() => {
    setStartError("");
    window.scrollTo(0, 0);
  }, [id]);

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

  const startForm = (
    <StartForm inputRef={input} error={startError} isStarting={isStarting} onStart={start} />
  );
  const themeToggle = <ThemeToggle theme={theme} onToggle={toggleTheme} />;
  if (!id) {
    return <Landing startForm={startForm} themeToggle={themeToggle} newestId={audits[0]?.id} />;
  }

  return (
    <>
      <header className="top">
        <div className="top-row">
          <h1 className="brand">
            <a href="#">AuditLens</a>
          </h1>
          {themeToggle}
        </div>
        {startForm}
      </header>
      <div className="columns">
        <main>
          {(audit || error) && (
            <Report audit={audit} error={error} isStarting={isStarting} onStart={start} />
          )}
        </main>
        {audits.length > 0 && <EarlierAudits audits={audits} currentId={id} />}
      </div>
    </>
  );
}
