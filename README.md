# AuditLens MCP

Checks a web page for speed, accessibility, SEO and broken links, then says what to fix first. Use it from a page in your browser, or from an AI app through MCP.

**[Try it live](https://auditlens-production-b4a55ae6.up.railway.app)**: paste the address of a page and run an audit. You do not need an account.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/landing-dark.png">
  <img src="docs/landing-light.png" alt="The AuditLens start page, with a field for the address of a page and an example report below it">
</picture>

A report on a W3C demo page that was made with accessibility problems on purpose:

![An AuditLens report with scores for speed, accessibility, SEO and links, and a list of what to fix first](docs/report.png)

**Status:** ready to use online or on your own computer, with four checks, a web page and four MCP tools.

## Setup

You need Node.js 22.22.2 or newer (`node -v` shows your version) and Google Chrome.

```bash
npm install
npm run db:init
npm test
```

## Use the web page

```bash
npm run web
```

Open http://localhost:4321, paste the address of a page and press "Run audit". The report opens on its own page, next to a sidebar with your earlier audits. The button at the top of the sidebar folds it. The sun or moon button switches between light and dark. Leave the terminal open while you use it. This also starts the worker, so you do not need `npm run worker`. Only your computer can open the page.

You need an account to run audits on the page. If you press "Run audit" before logging in, the audit starts once you have. You see your own audits, and those that were started without an account, such as from an AI app or the command line. Accounts are saved in the database on your computer. There is no way yet to reset a forgotten password.

To change the page itself, use `npm run dev` instead. It opens on another address, which it prints, and shows your changes as you save them.

Set `AUDITLENS_WEB_PORT` in `.env` to use another port.

## Put it online

The `Dockerfile` holds everything for a server on the internet, with Chromium, and `railway.json` the settings for [Railway](https://railway.com). In Railway:

1. Make a service from this repository.
2. Add a volume to it with the mount path `/data`. It keeps the database, which would otherwise be lost with every update.
3. Under Settings, Networking, generate a domain. Deploy again if AuditLens started before it had one.
4. Limit the memory to 2 GB and set a spending limit, so that a heavy page cannot cost much.

On another host, set `AUDITLENS_PUBLIC_URL` to the full address, such as `https://example.com`. The host must handle https and send each visitor's address in the `X-Real-IP` header, replacing any that the visitor sent.

Online, visitors can run audits without an account. Only their browser can open those, for 30 days. If they sign up or log in, the audits move to their account. Each guest or account can have two unfinished audits, each network address can start five an hour, and the site runs at most 100 a day. Everyone sees three sample reports, which are made at the first start.

Speed scores are often lower than on your own computer, because a small server is slower.

## Connect an AI app

Add this to the app's MCP settings, with your own path to this folder in all three places:

```json
{
  "mcpServers": {
    "auditlens": {
      "command": "node",
      "args": [
        "C:/path/to/AuditLens/node_modules/tsx/dist/cli.mjs",
        "--env-file-if-exists=C:/path/to/AuditLens/.env",
        "C:/path/to/AuditLens/src/server.ts"
      ]
    }
  }
}
```

The app starts the server itself. You start the worker, and leave it running while you use the tools. Skip this if `npm run web` is already running:

```bash
npm run worker
```

Then ask the app something like "Audit https://example.com and tell me what to fix first."

| Tool | What it does |
|---|---|
| `start_audit` | Queues a page and returns an audit ID at once |
| `get_audit_status` | Says how far the audit is |
| `get_report` | Returns the scores and issues, most important first |
| `compare_audits` | Shows what changed since an earlier audit of the page |

## What it checks

| Check | What it looks at |
|---|---|
| `performance` | Loading speed, from the middle of three Lighthouse runs |
| `accessibility` | Whether people with disabilities can use the page, using axe through Lighthouse |
| `seo` | Whether search engines can read and list the page |
| `links` | Broken links, up to 200 per page |

An audit usually takes one to two minutes. Automatic tests find only some accessibility problems, so a score of 100 does not prove that a page is accessible.

## Try one check

```bash
npm run check -- https://example.com links
```

Use `performance`, `accessibility`, `seo` or `links`. It opens the page in a hidden Chrome window and prints the score and issues as JSON. Private addresses such as localhost are refused.

## Try the worker without MCP

Start the worker in one terminal and leave it running. If one is already running, a second one stops by itself.

```bash
npm run worker
```

In another terminal, queue a page. This prints an audit ID, which you use to get the saved report:

```bash
npm run queue -- https://example.com
npm run report -- <audit ID>
```

## Safety

AuditLens only opens public web pages. It refuses localhost, private networks and addresses that do not use http or https.

Chrome sends all its traffic through a small proxy on your computer (`src/core/safeProxy.ts`). The proxy refuses private addresses too, so a page's scripts, images and redirects cannot reach your router or other local services.

AuditLens also makes a few simple requests without Chrome: to follow a page's redirects and to test its links. They connect to the exact address that was checked, so a hostile site cannot switch to a private one in between.

Passwords are saved as slow, salted hashes (scrypt), and logins only as hashes. After ten wrong passwords in a row, an email address has to wait 15 minutes. There are also limits on logins, new accounts and requests in total, and each person can have ten unfinished audits. Accounts keep people apart on the web page only: anyone who can open the database file, or use the MCP server on your computer, can read every audit.

Online, logins only work over https. Chromium cannot use its own sandbox in a container, so it runs as a user who cannot read the database (`docker/chrome.sh`). There is no email confirmation and no way to reset a password, so add those before people depend on their accounts.

## If something goes wrong

| Problem | What to do |
|---|---|
| An audit stays `queued` | Start the worker with `npm run web` or `npm run worker` |
| "The worker stopped during this audit" | The worker was closed halfway. Start the audit again |
| "Blocked: ... is a private address" | AuditLens only tests public pages, so it cannot audit a site on localhost |
| "Lighthouse failed: ... (Status code: 404)" | Check the address in your browser |
| Chrome is not found | Install Google Chrome, or set `CHROME_PATH` to its full path |
| The speed score differs between audits | A few points is normal. Look for larger changes |
| The AI app does not show the tools | Check the three paths in its settings, then restart the app |

## Tests

```bash
npm test
npm run typecheck
```

One test opens Chrome for a moment, to check that a page cannot reach private addresses. No test needs the internet.

GitHub runs the same commands on Windows and Linux after every push (`.github/workflows/test.yml`).

## How it works

```
You -> AI app -> MCP server -> Database <- Worker -> Website
You -> Web page -------------> Database
```

The server saves a job and answers at once. The worker does the slow testing and saves the results.

## Folders

| Path | Purpose |
|---|---|
| `src/server.ts` | The MCP server the AI app connects to |
| `src/createServer.ts` | Builds the server and its tools |
| `src/web.ts` | Starts the web page and the worker |
| `src/dev.ts` | Like `src/web.ts`, for working on the page |
| `src/web/server.ts` | The server behind the web page |
| `src/web/accounts.ts` | Signing up, logging in and logging out |
| `src/web/client/` | The web page, made with React: `landing/`, `report/`, `account/` and what they share in `shared/` |
| `src/worker.ts` | Runs waiting audits, without the web page |
| `src/check.ts` | Runs one check, without MCP |
| `src/cli.ts` | Queues an audit or prints its report, without MCP |
| `src/tools/` | One file per MCP tool |
| `src/checks/` | One file per type of test |
| `src/core/` | Running audits, priorities and URL safety |
| `src/db/` | Database tables and queries |
| `tests/` | Automated tests |
| `Dockerfile`, `docker/` | For running it on a server |
| `docs/` | Screenshots for this README |
| `data/` | The database file (not committed) |

## Build order

- [x] 1. Project and database
- [x] 2. URL safety and the Lighthouse check, without MCP
- [x] 3. Worker and saved results
- [x] 4. MCP server with the first three tools
- [x] 5. Other checks, priorities and `compare_audits`
- [x] 6. More tests and docs
