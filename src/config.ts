import * as dotenv from "dotenv";
dotenv.config();

class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

function validateRequired(key: string): string {
  const value = process.env[key];
  if (!value || value.trim() === "") {
    throw new ConfigurationError(
      `Missing required environment variable: ${key}`
    );
  }
  return value;
}

function validatePositiveInteger(key: string, defaultValue?: number): number {
  const value = process.env[key];
  if (!value) {
    if (defaultValue !== undefined) {
      return defaultValue;
    }
    throw new ConfigurationError(
      `Missing required environment variable: ${key}`
    );
  }

  const parsed = parseInt(value, 10);
  if (isNaN(parsed) || parsed <= 0) {
    throw new ConfigurationError(
      `Environment variable ${key} must be a positive integer, got: ${value}`
    );
  }
  return parsed;
}

function validateUrl(key: string, value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new ConfigurationError(
      `Environment variable ${key} must be a valid URL, got: ${value}`
    );
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ConfigurationError(
      `Environment variable ${key} must use http or https, got: ${value}`
    );
  }

  return value;
}

export interface Config {
  baseUrl: string;
  discordApiKey: string;
  discordChannelId: string;
  pollIntervalMs: number;
  reportApiKey: string;
  reportApiUrl: string;
  reportUrl: string;
  reportsDbPath: string;
}

function loadConfig(): Config {
  const baseUrl = validateUrl(
    "BASE_URL",
    validateRequired("BASE_URL")
  ).replace(/\/?$/, "/");
  const pollSeconds = validatePositiveInteger("REPORT_POLL_SECONDS", 60);

  // The report link path is configurable: not every XenForo install lives
  // under a `/forums/` subpath.
  const rawReportUrl = process.env.REPORT_URL?.trim();
  const reportUrl = (
    rawReportUrl
      ? validateUrl("REPORT_URL", rawReportUrl)
      : `${baseUrl}forums/reports/`
  ).replace(/\/?$/, "/");

  return {
    baseUrl,
    discordApiKey: validateRequired("DISCORD_API_KEY"),
    discordChannelId: validateRequired("DISCORD_REPORT_CHANNEL_ID"),
    pollIntervalMs: pollSeconds * 1000,
    reportApiKey: validateRequired("REPORT_API_KEY"),
    reportApiUrl: `${baseUrl}api/reports/`,
    reportUrl,
    reportsDbPath: process.env.REPORTS_DB_PATH?.trim() || "reports",
  };
}

// Validate and export config at module load time
export const config = loadConfig();
