import {
  Client,
  Events,
  GatewayIntentBits,
  TextChannel,
} from "discord.js";
import { Config } from "./config";
import { buildReportEmbed } from "./embed";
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
    return new Promise((resolve, reject) => {
      this.client.once(Events.ClientReady, async (c) => {
        console.log(`Ready! Logged in as ${c.user.tag}`);

        // Validate and cache the channel
        try {
          await this.validateChannel();
          resolve();
        } catch (error) {
          reject(error);
        }
      });

      this.client.once(Events.Error, (error) => {
        console.error("Discord client error:", error);
        reject(new Error("Failed to connect to Discord"));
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

    console.log(`Validated Discord channel: ${this.channel.name}`);
  }

  async sendReport(report: Report): Promise<boolean> {
    if (!this.channel) {
      console.error("Cannot send report: channel not initialized");
      return false;
    }

    try {
      await this.channel.send({ embeds: [buildReportEmbed(report)] });
      return true;
    } catch (error) {
      console.error("Failed to send Discord message:", error);
      return false;
    }
  }

  async disconnect(): Promise<void> {
    await this.client.destroy();
    console.log("Discord client disconnected");
  }
}
