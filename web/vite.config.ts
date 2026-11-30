// The openlxx.org frontend: React, built by Vite into build/web/. Each page
// is also rendered to static HTML at build time (web/prerender.ts), so pages
// read completely without JavaScript and React hydrates them.
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  build: {
    outDir: "../build/web",
    emptyOutDir: true,
  },
});
