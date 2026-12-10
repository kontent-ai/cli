// Logging seam, replacing data-ops' src/log.ts: data-ops prints warnings with console and chalk,
// this copy hands each one to the callback in the options, so the CLI collects them as data.

type LoggableLogLevel = "standard" | "verbose";

export type LogOptions = Readonly<{
  onWarning: (message: string) => void;
}>;

export const logWarning = (
  options: LogOptions,
  _logAtLevel: LoggableLogLevel,
  ...messages: ReadonlyArray<string>
) => options.onWarning(messages.join(" "));
