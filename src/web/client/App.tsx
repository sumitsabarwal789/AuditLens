// Shows the landing page, or an audit when the address has one.
import { useCallback, useEffect, useRef, useState } from "react";
import type { AuditSummary, Me } from "../apiTypes.js";
import { AccountButton } from "./account/AccountButton.js";
import { AccountCard } from "./account/AccountCard.js";
import { Landing } from "./landing/Landing.js";
import { Report } from "./report/Report.js";
import { Sidebar } from "./report/Sidebar.js";
import { useAudit } from "./report/useAudit.js";
import { useAuditId } from "./report/useAuditId.js";
import { ApiError, getAudits, getMe, startAudit } from "./shared/api.js";
import { StartForm } from "./shared/StartForm.js";
import { ThemeToggle } from "./shared/ThemeToggle.js";
import { useTheme } from "./shared/useTheme.js";

export function App() {
  const id = useAuditId();
  const [theme, toggleTheme] = useTheme();
  const [audits, setAudits] = useState<AuditSummary[]>([]);
  const [startError, setStartError] = useState("");
  const [isStarting, setIsStarting] = useState(false);
  const [user, setUser] = useState<Me["user"]>(null);
  const [allowsGuests, setAllowsGuests] = useState(false);
  // A page to audit that is waiting for someone to log in.
  const [waitingUrl, setWaitingUrl] = useState<string>();
  const [isCardOpen, setIsCardOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const loadAudits = useCallback(() => {
    // If the server cannot be reached, keep the list as it was. The report or the form says so.
    getAudits().then(setAudits, () => {});
  }, []);
  useEffect(() => {
    // If the server cannot be reached, the form says so.
    getMe().then(
      (me) => {
        setUser(me.user);
        setAllowsGuests(me.allowsGuests);
      },
      () => {},
    );
  }, []);
  useEffect(() => {
    if (user || allowsGuests) loadAudits();
  }, [user, allowsGuests, loadAudits]);
  const { audit, error } = useAudit(id, user?.email, loadAudits);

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
      if (reason instanceof ApiError && reason.status === 401) {
        setUser(null); // the login may have ended since the page was opened
        setWaitingUrl(url);
        setIsCardOpen(true);
        return false;
      }
      setStartError(reason instanceof Error ? reason.message : String(reason));
      input.current?.focus();
      return false;
    } finally {
      setIsStarting(false);
    }
  }

  function changeUser(newUser: Me["user"]) {
    setUser(newUser);
    if (!newUser) window.location.hash = ""; // the audit on screen may belong to the account
    setAudits([]); // each person has their own
    if (newUser && waitingUrl) start(waitingUrl);
  }

  const startForm = (
    <StartForm inputRef={input} error={startError} isStarting={isStarting} onStart={start} />
  );
  const themeToggle = <ThemeToggle theme={theme} onToggle={toggleTheme} />;
  const accountCard = (
    <AccountCard
      isOpen={isCardOpen}
      user={user}
      isForAudit={waitingUrl !== undefined}
      allowsGuests={allowsGuests}
      onClose={() => {
        setIsCardOpen(false);
        setWaitingUrl(undefined);
      }}
      onChange={changeUser}
    />
  );
  if (!id) {
    return (
      <>
        <Landing
          startForm={startForm}
          themeToggle={themeToggle}
          user={user}
          allowsGuests={allowsGuests}
          onOpenAccount={() => setIsCardOpen(true)}
          newestId={audits[0]?.id}
        />
        {accountCard}
      </>
    );
  }

  return (
    <div className="workspace">
      <Sidebar
        audits={audits}
        currentId={id}
        footer={
          <>
            <AccountButton user={user} hasText onOpen={() => setIsCardOpen(true)} />
            {themeToggle}
          </>
        }
      />
      <main>
        {startForm}
        {(audit || error) && (
          <Report audit={audit} error={error} isStarting={isStarting} onStart={start} />
        )}
      </main>
      {accountCard}
    </div>
  );
}
