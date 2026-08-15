import { mkdir } from "node:fs/promises";
import { loadDotEnv } from "./env.js";
loadDotEnv();
const { loadConfig } = await import("./config.js");
const { SentinelDatabase } = await import("./infrastructure/database.js");
const { MonitorService } = await import("./services/monitor.js");
const { buildServer } = await import("./http/server.js");
const config = loadConfig();
await mkdir(config.dataDir, { recursive: true });
const database = new SentinelDatabase(config.databasePath);
const monitor = new MonitorService(config, database);
const server = buildServer(config, database);
let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  server.log.info({ signal }, "Cerrando Sentinel");
  await monitor.stop();
  await server.close();
  database.close();
}
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("uncaughtException", (error) => {
  server.log.fatal(error);
  void shutdown("uncaughtException").finally(() => process.exit(1));
});
process.on("unhandledRejection", (error) => {
  server.log.fatal(error);
  void shutdown("unhandledRejection").finally(() => process.exit(1));
});

try {
  await server.listen({ host: config.host, port: config.port });
  await monitor.start();
} catch (error) {
  server.log.fatal(error, "No se pudo iniciar Sentinel");
  await shutdown("startupFailure");
  process.exitCode = 1;
}
