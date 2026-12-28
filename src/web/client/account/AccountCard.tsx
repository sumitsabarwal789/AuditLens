// The card for logging in, signing up and logging out. It pops out of the button that opened it.
import { useEffect, useRef, useState } from "react";
import type { Me } from "../../apiTypes.js";
import { logIn, logOut, signUp } from "../shared/api.js";

const texts = {
  login: { title: "Welcome back", intro: "Log in to run audits and see your reports.", submit: "Log in" },
  signup: {
    title: "Create your account",
    intro: "You need one to run audits. Your reports stay private to you.",
    submit: "Create account",
  },
} as const;

// For when audits also work without an account.
const guestIntros = {
  login: "Log in to see your reports. Those you made as a guest move to your account.",
  signup: "An account keeps the reports you made as a guest. A forgotten password cannot be reset.",
};

interface Props {
  isOpen: boolean;
  user: Me["user"];
  /** Someone wanted to run an audit, which continues after logging in. */
  isForAudit: boolean;
  /** Whether audits also work without an account. */
  allowsGuests: boolean;
  onClose: () => void;
  /** Called with the person who logged in, or with null after logging out. */
  onChange: (user: Me["user"]) => void;
}

export function AccountCard({
  isOpen,
  user,
  isForAudit,
  allowsGuests,
  onClose,
  onChange,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<keyof typeof texts>("login");
  const [wasOpen, setWasOpen] = useState(isOpen);
  const [shownUser, setShownUser] = useState(user);
  const [isLeaving, setIsLeaving] = useState(false); // asking whether to log out
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isShown, setIsShown] = useState(false);
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const text = texts[mode];

  // Shows who was logged in when it opened, so that the card does not change while it closes.
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setShownUser(user);
      setIsLeaving(false);
    }
  }

  useEffect(() => {
    const card = dialog.current;
    if (!card || card.open === isOpen) return;
    if (!isOpen) return card.close();
    const opener = document.activeElement?.getBoundingClientRect();
    card.showModal();
    emailInput.current?.focus();
    if (opener) growFrom(card, opener);
  }, [isOpen]);

  // Also runs when the Esc key closes the card.
  function handleClose() {
    setPassword("");
    setIsShown(false);
    setError("");
    onClose();
  }

  async function send(request: () => Promise<Me>) {
    setError("");
    setIsSending(true);
    try {
      const { user } = await request();
      dialog.current?.close();
      onChange(user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setIsSending(false);
    }
  }

  const errorText = (
    <p id="account-error" className="error" role="alert">
      {error}
    </p>
  );

  return (
    <dialog
      ref={dialog}
      className="account-card"
      aria-labelledby="account-title"
      onClose={handleClose}
      // The dialog itself is only hit outside the card, because its content fills the card.
      onPointerDown={(event) => event.target === dialog.current && dialog.current.close()}
    >
      <div className="account-content">
        <button
          type="button"
          className="close"
          aria-label="Close"
          onClick={() => dialog.current?.close()}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
          </svg>
        </button>
        <h2 id="account-title">
          {!shownUser ? text.title : isLeaving ? "Log out?" : "Your account"}
        </h2>
        {shownUser ? (
          <>
            {isLeaving ? (
              <p id="logout-warning">
                {allowsGuests
                  ? "You cannot see your reports until you log in again. "
                  : "You cannot run audits or see your reports until you log in again. "}
                Nothing is deleted.
              </p>
            ) : (
              <p>
                Logged in as <strong>{shownUser.email}</strong>
              </p>
            )}
            {errorText}
            {isLeaving ? (
              <div className="choices">
                <button
                  type="button"
                  autoFocus
                  aria-describedby="logout-warning"
                  onClick={() => setIsLeaving(false)}
                >
                  Stay logged in
                </button>
                <button
                  type="button"
                  className="danger"
                  disabled={isSending}
                  onClick={() => send(logOut)}
                >
                  Log out
                </button>
              </div>
            ) : (
              <button type="button" className="with-arrow" onClick={() => setIsLeaving(true)}>
                Log out
              </button>
            )}
          </>
        ) : (
          <>
            <p>
              {isForAudit
                ? "Log in or sign up to run this audit."
                : allowsGuests
                  ? guestIntros[mode]
                  : text.intro}
            </p>
            <div className="modes">
              {(["login", "signup"] as const).map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={mode === name}
                  onClick={() => {
                    setError("");
                    setMode(name);
                  }}
                >
                  {name === "login" ? "Log in" : "Sign up"}
                </button>
              ))}
            </div>
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                send(() => (mode === "login" ? logIn : signUp)(email, password));
              }}
            >
              <label htmlFor="email">Email</label>
              <input
                ref={emailInput}
                id="email"
                type="email"
                autoComplete="username"
                aria-describedby="account-error"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
              <label htmlFor="password">Password</label>
              <div className="password">
                <input
                  id="password"
                  type={isShown ? "text" : "password"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-describedby={mode === "signup" ? "password-hint account-error" : "account-error"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                <button type="button" onClick={() => setIsShown(!isShown)}>
                  {isShown ? "Hide" : "Show"}
                </button>
              </div>
              {mode === "signup" && (
                <p id="password-hint" className="hint">
                  At least 8 characters.
                </p>
              )}
              {errorText}
              <button type="submit" className="with-arrow" disabled={isSending}>
                {text.submit}
              </button>
            </form>
          </>
        )}
      </div>
    </dialog>
  );
}

// account.css scales the card up from this point.
function growFrom(card: HTMLElement, opener: DOMRect): void {
  // Unlike getBoundingClientRect, these are not changed by the animation that just started.
  const x = opener.left + opener.width / 2 - card.offsetLeft;
  const y = opener.top + opener.height / 2 - card.offsetTop;
  card.style.transformOrigin = `${x}px ${y}px`;
}
