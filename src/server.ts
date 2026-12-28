// The MCP server that the AI app connects to.
// Never use console.log in the server: stdout carries MCP messages. Use console.error.
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./createServer.js";
import { openDatabase } from "./db/client.js";

const db = openDatabase();
serveStdio(() => createServer(db));
console.error("AuditLens server ready.");
