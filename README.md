# AuditLens MCP

An MCP server that checks a web page for speed, accessibility, SEO and broken links, then says what to fix first.

**Status:** the database, the performance check and the worker are ready. The other checks and the MCP tools are not built yet.

## Setup

You need Node.js 22.19 or newer (`node -v` shows your version) and Google Chrome.

```bash
npm install
npm run db:init
npm test
```

## Try the performance check

```bash
npm run check -- https://example.com
```

It opens the page in a hidden Chrome window and prints the score and issues as JSON. Private addresses such as localhost are refused.

## Try the worker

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
| `src/worker.ts` | Runs waiting audits |
| `src/check.ts` | Runs the performance check once, without MCP |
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
- [ ] 4. MCP server with the first three tools
- [ ] 5. Other checks, priorities and `compare_audits`
- [ ] 6. More tests and docs
