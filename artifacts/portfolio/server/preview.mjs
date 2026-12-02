// Production renderer/collector preview, with a separate synthetic namespace.
// Never enable testMode in the published entrypoint (server/index.mjs).
import { createPortfolioServer } from "./index.mjs";

const port = Number(process.env.PORT);
if (!Number.isInteger(port) || port <= 0 || port > 65535) throw Error("Valid PORT required");
const server = await createPortfolioServer({
  experimentOptions: {
    enabled: true, testMode: true, experiment: "test:portfolio-home-preview",
    start: new Date().toISOString(), share: 50,
  },
});
server.listen(port, "0.0.0.0", () => process.stdout.write(`Production-like experiment preview listening on ${port}; synthetic data only\n`));
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => server.close(() => process.exit(0)));
