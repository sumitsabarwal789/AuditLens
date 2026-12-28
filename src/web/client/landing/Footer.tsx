// The end of the landing page: the hero's hills again, now at night.
import { Logo } from "../shared/Logo.js";

interface Props {
  sections: readonly (readonly [id: string, name: string])[];
  isLoggedIn: boolean;
  onOpenSection: (id: string) => void;
  onOpenAccount: () => void;
}

function goToAuditBox() {
  window.scrollTo(0, 0);
  document.getElementById("url")?.focus({ preventScroll: true });
}

export function Footer({ sections, isLoggedIn, onOpenSection, onOpenAccount }: Props) {
  return (
    <footer className="site-foot">
      <div className="foot-columns">
        <div>
          <p className="brand">
            <Logo />
            AuditLens
          </p>
          <p>Find out what to fix first on any web page.</p>
        </div>
        <div>
          <h2>On this page</h2>
          <ul>
            {sections.map(([id, name]) => (
              <li key={id}>
                <button type="button" onClick={() => onOpenSection(id)}>
                  {name}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2>Get started</h2>
          <ul>
            <li>
              <button type="button" onClick={goToAuditBox}>
                Run an audit
              </button>
            </li>
            <li>
              <button type="button" onClick={onOpenAccount}>
                {isLoggedIn ? "Your account" : "Log in"}
              </button>
            </li>
          </ul>
        </div>
      </div>
      <p className="foot-note">Fix the first problem, then run the audit again.</p>
      <svg viewBox="0 0 1440 200" preserveAspectRatio="none" aria-hidden="true">
        <path fill="#ee8379" d="M500 200C680 20 960 0 1180 200Z" />
        <path fill="#17305c" d="M0 40C200 50 420 120 640 200H0ZM1440 10C1240 30 1080 110 900 200H1440Z" />
        <path fill="#2a48b8" d="M0 150C300 90 560 170 820 165C1080 160 1260 100 1440 120V200H0Z" />
      </svg>
    </footer>
  );
}
