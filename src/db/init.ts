// Run with: npm run db:init
import { getDbPath, openDatabase } from "./client.js";

openDatabase().close();
console.log(`Database ready: ${getDbPath()}`);
