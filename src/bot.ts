import {
  Client,
  Events,
  GatewayIntentBits,
  TextChannel,
} from "discord.js";
import { Config } from "./config";
import { buildReportEmbed } from "./embed";
import { logger } from "./logger";
import { Report } from "./report";
import { IDiscordBot } from "./report-service";

export class DiscordBot implements IDiscordBot {
  private readonly client: Client;
  private readonly token: string;
  private readonly channelId: string;
  private channel: TextChannel | null = null;

  constructor(config: Config) {
    this.client = new Client({ intents: [GatewayIntentBits.Guilds] });
    this.token = config.discordApiKey;
    this.channelId = config.discordChannelId;
  }

  async connect(): Promise<void> {
    // Persistent connection diagnostics: fire for the lifetime of the client so
    // transient disconnects/reconnects are visible in the logs.
    this.client.on(Events.ShardError, (error, shardId) => {
      logger.error(`Discord shard #${shardId} error:`, error);
    });
    this.client.on(Events.Error, (error) => {
      logger.error("Discord client error:", error);
    });
    this.client.on(Events.ShardDisconnect, (event, shardId) => {
      logger.warn(
        `Discord shard #${shardId} disconnected (code ${event?.code ?? "unknown"})`
      );
    });
    this.client.on(Events.ShardReconnecting, (shardId) => {
      logger.info(`Discord shard #${shardId} reconnecting`);
    });
    this.client.on(Events.ShardResume, (shardId, replayed) => {
      logger.info(
        `Discord shard #${shardId} resumed (replayed ${replayed} events)`
      );
    });

    return new Promise((resolve, reject) => {
      this.client.once(Events.ClientReady, async (c) => {
        logger.info(`Ready! Logged in as ${c.user.tag}`);

        // Validate and cache the channel
        try {
          await this.validateChannel();
          resolve();
        } catch (error) {
          reject(error);
        }
      });

      this.client.login(this.token).catch(reject);
    });
  }

  private async validateChannel(): Promise<void> {
    const channel = this.client.channels.cache.get(this.channelId);

    if (!channel) {
      // Try fetching the channel if not in cache
      try {
        const fetchedChannel = await this.client.channels.fetch(this.channelId);
        if (!fetchedChannel) {
          throw new Error(
            `Discord channel not found: ${this.channelId}. Please verify the channel ID.`
          );
        }
        if (!fetchedChannel.isTextBased()) {
          throw new Error(
            `Discord channel ${this.channelId} is not a text channel`
          );
        }
        this.channel = fetchedChannel as TextChannel;
      } catch (error) {
        throw new Error(
          `Failed to fetch Discord channel ${this.channelId}: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    } else {
      if (!channel.isTextBased()) {
        throw new Error(
          `Discord channel ${this.channelId} is not a text channel`
        );
      }
      this.channel = channel as TextChannel;
    }

    logger.info(`Validated Discord channel: ${this.channel.name}`);
  }

  async sendReport(report: Report): Promise<boolean> {
    if (!this.channel) {
      logger.error(
        `Cannot send report #${report.report_id}: channel not initialized`
      );
      return false;
    }

    try {
      await this.channel.send({ embeds: [buildReportEmbed(report)] });
      return true;
    } catch (error) {
      logger.error(
        `Failed to send Discord message for report #${report.report_id}:`,
        error
      );
      return false;
    }
  }

  async disconnect(): Promise<void> {
    await this.client.destroy();
    logger.info("Discord client disconnected");
  }
}
