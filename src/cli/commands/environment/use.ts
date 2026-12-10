import { isGuid } from "../../../core/lib/guid.js";
import type { RegisterCommand } from "../../types/yargs.js";
import { invalidEnvIdMessage } from "../shared/invalidEnvIdMessage.js";
import { runCommand } from "../shared/runCommand.js";

export const register: RegisterCommand = (sub, deps) =>
  sub.command({
    command: "use <envId>",
    describe: "Set the default environment used when --envId is omitted",
    builder: (b) =>
      b
        .positional("envId", {
          type: "string",
          demandOption: true,
          describe: "Environment ID (Guid)",
        })
        // Checked here too, so a malformed id is reported before any credential lookup.
        .check((args) => (isGuid(args.envId.trim()) ? true : invalidEnvIdMessage(args.envId))),
    handler: async (args) =>
      runCommand({ trackAs: null, args, deps }, async (logger) => {
        const { runUse } = await import("./runEnvironment.js");
        return runUse(args, deps, logger);
      }),
  });
