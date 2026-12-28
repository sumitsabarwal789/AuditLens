// The first page: what AuditLens does, a box to start an audit and an example report.
import type { ReactNode } from "react";
import type { Me } from "../../apiTypes.js";
import { AccountButton } from "../account/AccountButton.js";
import { IssueList } from "../report/IssueList.js";
import { Scores } from "../report/Scores.js";
import { Logo } from "../shared/Logo.js";
import { Scenery } from "../shared/Scenery.js";
import { example } from "./example.js";
import { Footer } from "./Footer.js";
import { Glass } from "./Glass.js";

// Some of the things that the four checks look at, for the moving strip under the example.
const tested = [
  "Largest Contentful Paint",
  "Colour contrast",
  "Meta description",
  "Broken links",
  "Layout shift",
  "Form labels",
  "Page title",
  "Unused JavaScript",
  "Image descriptions",
];

const sections = [
  ["checks", "What it checks"],
  ["compare", "Compare audits"],
  ["claude", "Use with Claude"],
] as const;

const openSection = (id: string) => document.getElementById(id)?.scrollIntoView();

interface Props {
  startForm: ReactNode;
  themeToggle: ReactNode;
  user: Me["user"];
  /** Whether audits also work without an account. */
  allowsGuests: boolean;
  onOpenAccount: () => void;
  /** The audit that "Your audits" opens. Missing when there are none yet. */
  newestId: string | undefined;
}

export function Landing({
  startForm,
  themeToggle,
  user,
  allowsGuests,
  onOpenAccount,
  newestId,
}: Props) {
  return (
    <div className="landing">
      <header className="menu-bar">
        <Glass />
        <a className="brand" href="#">
          <Logo />
          AuditLens
        </a>
        <nav aria-label="On this page">
          {/* Not links: the part of the address after the # is the ID of an audit. */}
          {sections.map(([id, name]) => (
            <button key={id} type="button" onClick={() => openSection(id)}>
              {name}
            </button>
          ))}
        </nav>
        <div className="menu-end">
          {themeToggle}
          <AccountButton user={user} onOpen={onOpenAccount} />
          {newestId && (
            <a className="with-arrow" href={`#${newestId}`}>
              {/* A guest may only have the samples. */}
              {allowsGuests && !user ? "See reports" : "Your audits"}
            </a>
          )}
        </div>
      </header>

      <main>
        <div className="hero">
          <Scenery />
          <div className="intro">
            <h1>Find out what to fix first on any web page</h1>
            <p>
              Paste a link. AuditLens tests the page’s speed, accessibility, SEO and links, and puts
              the problems in order.{allowsGuests && " No account needed."}
            </p>
            {startForm}
          </div>
          <section className="board" aria-labelledby="example-title">
            <div className="board-head">
              <h2 id="example-title">Example report: example.com</h2>
            </div>
            <div className="board-body">
              <Scores audit={example} />
              <IssueList issues={example.issues} />
            </div>
          </section>
          <div className="strip" aria-hidden="true">
            {/* Twice, so that the strip can loop without a gap. */}
            {[...tested, ...tested].map((name, index) => (
              <span key={index}>{name}</span>
            ))}
          </div>
        </div>

        <section className="about" id="checks">
          <h2>What it checks</h2>
          <dl>
            <div>
              <dt>Speed</dt>
              <dd>
                Loads the page three times and uses the middle result, because a single run can be
                unusually fast or slow.
              </dd>
            </div>
            <div>
              <dt>Accessibility</dt>
              <dd>
                Looks for barriers such as faint text, fields without labels and images without a
                description. Automatic tests cannot find them all.
              </dd>
            </div>
            <div>
              <dt>SEO</dt>
              <dd>Checks that search engines can read the page, describe it and list it.</dd>
            </div>
            <div>
              <dt>Links</dt>
              <dd>Opens up to 200 links on the page and lists the broken ones.</dd>
            </div>
          </dl>
        </section>

        <section className="about" id="compare">
          <h2>See whether your fix worked</h2>
          <p>
            Run the audit again after a change. The report shows how each score moved, which
            problems are gone and which are new.
          </p>
        </section>

        <section className="about" id="claude">
          <h2>Ask Claude to do it</h2>
          <div>
            <p>
              AuditLens also works inside Claude and other AI apps that support MCP. The README
              explains how to connect it. Then ask, for example:
            </p>
            <blockquote>Audit https://example.com and tell me what to fix first.</blockquote>
            <p>Audits you start there show up here too.</p>
          </div>
        </section>
      </main>

      <Footer
        sections={sections}
        isLoggedIn={user !== null}
        onOpenSection={openSection}
        onOpenAccount={onOpenAccount}
      />
    </div>
  );
}
