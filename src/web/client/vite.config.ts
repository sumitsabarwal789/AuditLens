import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  plugins: [react()],
  server: {
    cors: false,
    // Without this, "npm run dev" would also serve the rest of the project, with the database.
    fs: {
      allow: [".", "../../../node_modules"].map((path) =>
        fileURLToPath(new URL(path, import.meta.url)),
      ),
    },
  },
  build: {
    outDir: fileURLToPath(new URL("../../../dist/web", import.meta.url)),
    emptyOutDir: true,
    rolldownOptions: {
      // Fixed names, because the server only serves the files it knows (see ../server.ts).
      // The font of style.css becomes style.woff2.
      output: { entryFileNames: "app.js", assetFileNames: "style[extname]" },
    },
  },
});
