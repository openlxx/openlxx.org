// The openlxx.org frontend: React, built by Vite into build/web/ (the server
// bundle into build/web-ssr/). Each page is also rendered to static HTML at
// build time (web/prerender.ts), so pages read completely without JavaScript
// and React hydrates them. BUILD_DIR builds elsewhere (make deploy/build stages).
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { defineConfig } from "vite";

const build = resolve(import.meta.dirname, "..", process.env.BUILD_DIR ?? "build");

export default defineConfig(({ isSsrBuild }) => ({
  root: import.meta.dirname,
  plugins: [react()],
  build: {
    outDir: resolve(build, isSsrBuild ? "web-ssr" : "web"),
    emptyOutDir: true,
  },
}));
