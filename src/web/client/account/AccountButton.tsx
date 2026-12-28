import type { Me } from "../../apiTypes.js";

interface Props {
  user: Me["user"];
  /** Also shows the email address, or what the button does. */
  hasText?: boolean;
  onOpen: () => void;
}

export function AccountButton({ user, hasText = false, onOpen }: Props) {
  const label = user ? `Your account: ${user.email}` : "Log in or sign up";
  return (
    <button
      type="button"
      className={hasText ? "icon-button account" : "icon-button"}
      aria-haspopup="dialog"
      aria-label={label}
      title={label}
      onClick={onOpen}
    >
      {user ? (
        <span className="initial">{user.email.charAt(0).toUpperCase()}</span>
      ) : (
        <svg
          width="20"
          height="20"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="10" cy="6.5" r="3.5" />
          <path d="M3 17.5c.6-3.4 3.4-5 7-5s6.4 1.6 7 5" />
        </svg>
      )}
      {hasText && <span className="label">{user?.email ?? label}</span>}
    </button>
  );
}
