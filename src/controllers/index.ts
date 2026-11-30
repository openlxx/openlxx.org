import Dependencies from "../lib/dependencies.js";
import { Controller } from "../lib/rest/controller.js";

// The site's pages are static files (see src/lib/site.ts); this answers the
// deploy's and monitoring's "is it up?".
const IndexController: Controller<Dependencies> = {
  basePath: "/",
  routes: [
    {
      path: "/healthz",
      method: "GET",
      handler: (_req, res) => {
        res.type("text/plain").send("ok\n");
      },
    },
  ],
};

export default IndexController;
