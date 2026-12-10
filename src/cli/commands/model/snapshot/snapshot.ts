import type { Argv } from "yargs";
import { isGuid } from "../../../../core/lib/guid.js";
import type { LogOptions } from "../../../log.js";
import type { RegisterCommand } from "../../../types/yargs.js";
import { invalidEnvIdMessage } from "../../shared/invalidEnvIdMessage.js";
import { runCommand } from "../../shared/runCommand.js";

const defaultSnapshotPath = "./content-model";

export const snapshotCommand = {
  command: "snapshot",
  describe:
    "Take a snapshot of the environment's content model, the folder model generators and data-ops sync read",
  builder: <T extends LogOptions>(b: Argv<T>) =>
    b
      .option("path", {
        type: "string",
        default: defaultSnapshotPath,
        describe:
          "Folder for the snapshot. Created when missing; otherwise it must be empty or hold a previous snapshot",
      })
      .option("envId", {
        type: "string",
        describe:
          "Environment ID (Guid). Falls back to the default set by `kontent environment use`",
      })
      .option("mapiKey", {
        type: "string",
        describe:
          "Management API key. Falls back to the KONTENT_MAPI_KEY environment variable, then to the logged-in user's token",
      })
      .option("replaceEnvironment", {
        type: "boolean",
        default: false,
        describe: "Replace a snapshot of another environment. Without it, such a folder is refused",
      })
      .example(
        "$0 model snapshot",
        `Take a snapshot of the default environment's content model in ${defaultSnapshotPath}`,
      )
      .example(
        "$0 model snapshot --envId <id> --path kontent/content-model",
        "Take a snapshot of an environment's content model in a folder of your choice",
      )
      .check((args) => (args.path.trim() === "" ? "--path must not be empty." : true))
      .check((args) =>
        args.envId === undefined || isGuid(args.envId) ? true : invalidEnvIdMessage(args.envId),
      )
      .check((args) => (args.mapiKey?.trim() === "" ? "--mapiKey must not be empty." : true)),
};

export const register: RegisterCommand = (sub, deps) =>
  sub.command({
    command: snapshotCommand.command,
    describe: snapshotCommand.describe,
    builder: (b) => snapshotCommand.builder(b),
    handler: async (args) =>
      runCommand({ trackAs: "model snapshot", args, deps }, async (logger) => {
        const { runSnapshot } = await import("./runSnapshot.js");
        return runSnapshot(args, deps, logger);
      }),
  });
