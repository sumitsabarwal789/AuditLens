// The first page: what AuditLens does, a box to start an audit and an example report.
import type { ReactNode } from "react";
import { example } from "./example.js";
import { IssueList } from "./IssueList.js";
import { Scores } from "./Scores.js";

interface Props {
  startForm: ReactNode;
  /** The audit that "Your audits" opens. Missing when there are none yet. */
  newestId: string | undefined;
}

export function Landing({ startForm, newestId }: Props) {
  return (
    <div className="landing">
      <header className="site-head">
        <a className="brand" href="#">
          AuditLens
        </a>
        {newestId && <a href={`#${newestId}`}>Your audits</a>}
      </header>

      <main>
        <div className="hero">
          <div className="hero-text">
            <h1>Find out what to fix first on any web page</h1>
            <p>
              Paste a link. AuditLens tests the page’s speed, accessibility, SEO and links, and puts
              the problems in order.
            </p>
            {startForm}
            <p className="hero-note">Takes one to two minutes. The page has to be public.</p>
          </div>
          <section className="example" aria-labelledby="example-title">
            <h2 id="example-title">Example: the report for example.com</h2>
            <Scores audit={example} />
            <IssueList issues={example.issues} />
          </section>
        </div>

        <section className="about">
          <h2>What it checks</h2>
          <dl>
            <dt>Speed</dt>
            <dd>
              Loads the page three times and uses the middle result, because a single run can be
              unusually fast or slow.
            </dd>
            <dt>Accessibility</dt>
            <dd>
              Looks for barriers such as faint text, fields without labels and images without a
              description. Automatic tests cannot find them all.
            </dd>
            <dt>SEO</dt>
            <dd>Checks that search engines can read the page, describe it and list it.</dd>
            <dt>Links</dt>
            <dd>Opens up to 200 links on the page and lists the broken ones.</dd>
          </dl>
        </section>

        <section className="about">
          <h2>See whether your fix worked</h2>
          <p>
            Run the audit again after a change. The report shows how each score moved, which
            problems are gone and which are new.
          </p>
        </section>

        <section className="about">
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

      <footer>Your audits are saved on this computer. There is no account.</footer>
    </div>
  );
}
