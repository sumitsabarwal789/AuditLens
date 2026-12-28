# AuditLens MCP

An MCP server that checks a web page for speed, accessibility, SEO and broken links, then says what to fix first.

**Status:** all four checks, the worker and the four MCP tools are ready. More tests and docs are still to come.

## Setup

You need Node.js 22.19 or newer (`node -v` shows your version) and Google Chrome.

```bash
npm install
npm run db:init
npm test
```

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

The app starts the server itself. You start the worker, and leave it running while you use the tools:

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

Start the worker in one terminal and leave it running. Run only one worker at a time.

```bash
npm run worker
```

In another terminal, queue a page. This prints an audit ID, which you use to get the saved report:

```bash
npm run queue -- https://example.com
npm run report -- <audit ID>
```

## How it works

```
You -> AI app -> MCP server -> Database <- Worker -> Website
```

The server saves a job and answers at once. The worker does the slow testing and saves the results.

## Folders

| Path | Purpose |
|---|---|
| `src/server.ts` | The MCP server the AI app connects to |
| `src/createServer.ts` | Builds the server and its tools |
| `src/worker.ts` | Runs waiting audits |
| `src/check.ts` | Runs one check, without MCP |
| `src/cli.ts` | Queues an audit or prints its report, without MCP |
| `src/tools/` | One file per MCP tool |
| `src/checks/` | One file per type of test |
| `src/core/` | Running audits, priorities and URL safety |
| `src/db/` | Database tables and queries |
| `tests/` | Automated tests |
| `data/` | The database file (not committed) |

## Build order

- [x] 1. Project and database
- [x] 2. URL safety and the Lighthouse check, without MCP
- [x] 3. Worker and saved results
- [x] 4. MCP server with the first three tools
- [x] 5. Other checks, priorities and `compare_audits`
- [ ] 6. More tests and docs
