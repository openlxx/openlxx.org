import express from "express";
import { apiRouter, openApi } from "./lib/api.js";
import { mcpRouter } from "./lib/mcp.js";
import { loadConfig } from "./lib/config.js";
import Dependencies from "./lib/dependencies.js";
import { registerController } from "./lib/rest/controller.js";
import { fromExpressApp } from "./lib/rest/application.js";
import IndexController from "./controllers/index.js";
import { accountsRouter } from "./council/accounts.js";
import { attentionCount, attentionHandler } from "./council/attention.js";
import { councilAuth, requireAdmin, requireMember } from "./council/auth.js";
import { membersRouter } from "./council/members.js";
import { newThreadHandler, threadHandler } from "./council/threads.js";
import { councilPool, councilUnavailableHandler, START_HINT } from "./council/db.js";
import {
  audioHandler,
  loadPages,
  loadRead,
  loadReview,
  loadSearch,
  GSB_DB,
  progressHandler,
  reviewHandler,
  saveVersionHandler,
  approveHandler,
  withdrawHandler,
  acceptHandler,
  alignHandler,
  suggestHandler,
  searchHandler,
  siteHandler,
} from "./lib/site.js";

async function main() {
  const config = loadConfig();
  console.log(`Server is running in ${config.nodeEnv} mode on port ${config.port}`);

  const dependencies: Dependencies = {
    council: councilPool(),
  };
  // Only a note: the site serves without the council database.
  dependencies.council.query("SELECT 1").then(
    () => console.log("Council database: connected"),
    (error: Error) =>
      console.warn(`Council database: not reachable (${error.message}); to start it, ${START_HINT}`)
  );
  const app = fromExpressApp(express(), dependencies);
  // nginx on the same machine: req.ip is the visitor's address (sign-in rate limits).
  app.set("trust proxy", "loopback");

  app.use((req, res, next) => {
    next();
  });

  for (const controller of [IndexController]) {
    registerController(app, controller);
  }
  app.use("/audio/word", audioHandler());
  const search = await loadSearch();
  app.get("/search/", searchHandler(search.answer));
  // The public API (#132, #133): JSON over gsb.sqlite, documented in README.md.
  const api = await openApi(GSB_DB, search.run);
  app.use("/api/v1", apiRouter(api));
  // The MCP endpoint (#134): tools over the same API; a browser's GET gets the page on /mcp/.
  app.use("/mcp", mcpRouter(api));
  // The review council (#89): every /review/ route has the member and a CSRF check.
  app.use("/review", councilAuth(), attentionCount);
  const render = await loadPages();
  app.use("/review", accountsRouter({ render }));
  app.use("/review", membersRouter({ render }));
  const review = await loadReview();
  app.get("/review/attention/", requireMember, attentionHandler(review));
  app.get(["/review/", "/review/:book/"], progressHandler(review));
  app.get(["/review/:book/:chapter/", "/review/:book/:chapter/:verse/"], reviewHandler(review));
  app.post("/review/:book/:chapter/:verse/", requireMember, saveVersionHandler(review));
  app.post("/review/:book/:chapter/:verse/threads/", requireMember, newThreadHandler(review));
  app.post("/review/:book/:chapter/:verse/threads/:thread/", requireMember, threadHandler(review));
  app.post("/review/:book/:chapter/:verse/approve", requireMember, approveHandler(review));
  app.post("/review/:book/:chapter/:verse/withdraw", requireMember, withdrawHandler(review));
  app.post("/review/:book/:chapter/:verse/accept", ...requireAdmin, acceptHandler(review));
  app.post("/review/:book/:chapter/:verse/align", requireMember, alignHandler(review));
  // An AI-suggested verse (#260): 503 until ANTHROPIC_API_KEY is set.
  app.post("/review/:book/:chapter/:verse/suggest", requireMember, suggestHandler(review));
  // A chapter with accepted verses (#123, #161), rendered here; the rest are prerendered.
  app.get(["/read/:book/:chapter/", "/study/:book/:chapter/"], await loadRead());
  app.use(siteHandler());
  app.use(councilUnavailableHandler(config.nodeEnv));

  app.listen(config.port, config.host, () => {
    console.log(`Server is running on http://${config.host}:${config.port}`);
  });
}

await main();
