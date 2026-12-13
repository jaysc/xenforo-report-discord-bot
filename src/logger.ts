const timestamp = (): string => new Date().toISOString();

function format(value: unknown): string {
  if (value instanceof Error) {
    return value.stack ?? `${value.name}: ${value.message}`;
  }
  return String(value);
}

/**
 * Minimal structured console logger with consistent ISO timestamps, so issues
 * (e.g. the bot "wandering off") can be correlated across poll cycles and
 * Discord connection events.
 */
export const logger = {
  info: (...args: unknown[]): void =>
    console.log(`[${timestamp()}]`, ...args.map(format)),
  warn: (...args: unknown[]): void =>
    console.warn(`[${timestamp()}]`, ...args.map(format)),
  error: (...args: unknown[]): void =>
    console.error(`[${timestamp()}]`, ...args.map(format)),
};
