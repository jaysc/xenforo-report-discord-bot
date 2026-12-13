import { config } from "./config";
import { ApiClient } from "./api-client";
import { ReportRepository } from "./report-repository";
import { DiscordBot } from "./bot";
import { ReportService } from "./report-service";
import { Poller } from "./poller";

async function main(): Promise<void> {
  console.log("Starting XenForo Report Consumer...");

  // Initialize Discord bot and connect
  const discord = new DiscordBot(config);
  await discord.connect();

  // Initialize data layer
  const api = new ApiClient(config);
  const repository = new ReportRepository(config.reportsDbPath);

  // Initialize service layer
  const service = new ReportService(api, repository, discord, config);

  // Initial load (no notifications to avoid spam). If the API is unreachable
  // this only logs; stored state is left untouched.
  console.log("Populating initial report data...");
  await service.processReports(false);

  const poller = new Poller({
    run: () => service.processReports(true),
    intervalMs: config.pollIntervalMs,
    onError: (error) => console.error("Error during report processing:", error),
  });

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down...`);
    await poller.stop();
    await discord.disconnect();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  console.log(
    `Starting polling schedule (every ${config.pollIntervalMs / 1000}s)`
  );
  poller.start();
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
