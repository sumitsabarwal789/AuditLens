// The list of audits next to a report. It folds to a narrow strip.
// Adapted from wensity's Sidebar: https://21st.dev/@wensity/components/sidebar
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { AuditSummary } from "../../apiTypes.js";
import { checkNames, checkTypes, formatDate, isToday, shortUrl } from "../shared/format.js";
import { Logo } from "../shared/Logo.js";

// The same width as in sidebar.css, where the sidebar moves above the report.
const SMALL_SCREEN = "(max-width: 56rem)";

interface Props {
  audits: AuditSummary[];
  currentId: string;
  /** The account and the light and dark button. */
  footer: ReactNode;
}

export function Sidebar({ audits, currentId, footer }: Props) {
  const [isFolded, setIsFolded] = useState(() => window.matchMedia(SMALL_SCREEN).matches);
  const [pillTop, setPillTop] = useState<number>();
  const list = useRef<HTMLDivElement>(null);
  const days = [
    { name: "Today", audits: audits.filter((audit) => isToday(audit.createdAt)) },
    { name: "Earlier", audits: audits.filter((audit) => !isToday(audit.createdAt)) },
  ];

  // The highlight is one element, so that it glides from one audit to the next.
  useLayoutEffect(() => {
    setPillTop(list.current?.querySelector<HTMLElement>("[aria-current]")?.offsetTop);
  }, [audits, currentId, isFolded]);

  return (
    <nav className={isFolded ? "sidebar folded" : "sidebar"} aria-label="Your audits">
      <div className="sidebar-head">
        <h1 className="brand">
          <a href="#">
            <Logo />
            <span className="label">AuditLens</span>
          </a>
        </h1>
        <button
          type="button"
          className="icon-button"
          aria-expanded={!isFolded}
          aria-label={isFolded ? "Open the sidebar" : "Fold the sidebar"}
          onClick={() => setIsFolded(!isFolded)}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="2.5" y="3" width="15" height="14" rx="3" />
            <path d={isFolded ? "M7.5 3v14M11 8l2 2-2 2" : "M7.5 3v14M13 8l-2 2 2 2"} />
          </svg>
        </button>
      </div>

      <div className="sidebar-list" ref={list}>
        {pillTop !== undefined && (
          <span className="pill" style={{ transform: `translateY(${pillTop}px)` }} />
        )}
        {days.map(
          (day) =>
            day.audits.length > 0 && (
              <div key={day.name} role="group" aria-label={day.name}>
                <p className="day label" aria-hidden="true">
                  {day.name}
                </p>
                {day.audits.map((audit) => (
                  <Item
                    key={audit.id}
                    audit={audit}
                    isCurrent={audit.id === currentId}
                    onOpen={() => window.matchMedia(SMALL_SCREEN).matches && setIsFolded(true)}
                  />
                ))}
              </div>
            ),
        )}
      </div>

      <div className="sidebar-foot">{footer}</div>
    </nav>
  );
}

interface ItemProps {
  audit: AuditSummary;
  isCurrent: boolean;
  onOpen: () => void;
}

function Item({ audit, isCurrent, onOpen }: ItemProps) {
  const url = shortUrl(audit.url);
  const time = formatDate(audit.finishedAt ?? audit.createdAt);
  return (
    <a
      className="sidebar-item"
      href={`#${audit.id}`}
      title={`${url}, ${time}`}
      aria-current={isCurrent ? "page" : undefined}
      onClick={onOpen}
    >
      <span className="tile" aria-hidden="true">
        {url.replace(/^www\./, "").charAt(0).toUpperCase()}
      </span>
      <span className="label">
        <span className="item-url">{url}</span>
        <span className="item-result">
          <time>{time}</time>
          <Results audit={audit} />
        </span>
      </span>
    </a>
  );
}

function Results({ audit: { status, scores } }: { audit: AuditSummary }) {
  if (status !== "completed") {
    const words = { queued: "Waiting", running: "Testing now", failed: "Failed" };
    return <span className="badge">{words[status]}</span>;
  }
  return (
    <span className="item-scores">
      {checkTypes.map((type) => (
        <span
          key={type}
          role="img"
          title={checkNames[type]}
          aria-label={`${checkNames[type]} ${scores[type] ?? "not tested"}`}
        >
          {scores[type] ?? "–"}
        </span>
      ))}
    </span>
  );
}
