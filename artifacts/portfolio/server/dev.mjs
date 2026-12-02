if (process.env.HOME_PREVIEW_SSR === "1") {
  await import("./preview.mjs");
} else {
  const { createServer } = await import("vite");
  const { fileURLToPath } = await import("node:url");
  const server = await createServer({
    configFile: fileURLToPath(new URL("../vite.config.ts", import.meta.url)),
  });
  await server.listen();
  server.printUrls();
}
