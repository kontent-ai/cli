import type { Argv } from "yargs";
import type { LogOptions } from "../../../log.js";
import type { RegisterCommand } from "../../../types/yargs.js";
import { runCommand } from "../../shared/runCommand.js";

const defaultContentModelPath = "./content-model";

export const pullCommand = {
  command: "pull",
  describe: "Pull the environment's content model into a folder of JSON files, one per entity",
  builder: <T extends LogOptions>(b: Argv<T>) =>
    b
      .option("path", {
        type: "string",
        default: defaultContentModelPath,
        describe:
          "Folder for the content model. Created when missing; otherwise it must be empty or hold a previous pull",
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
        describe:
          "Replace a folder pulled from another environment. Without it, such a folder is refused",
      })
      .example(
        "$0 model pull",
        `Pull the default environment's content model into ${defaultContentModelPath}`,
      )
      .example(
        "$0 model pull --envId <id> --path kontent/content-model",
        "Pull an environment's content model into a folder of your choice",
      )
      .check((args) => (args.path.trim() === "" ? "--path must not be empty." : true))
      .check((args) => (args.envId?.trim() === "" ? "--envId must not be empty." : true))
      .check((args) => (args.mapiKey?.trim() === "" ? "--mapiKey must not be empty." : true)),
};

export const register: RegisterCommand = (sub, deps) =>
  sub.command({
    command: pullCommand.command,
    describe: pullCommand.describe,
    builder: (b) => pullCommand.builder(b),
    handler: async (args) =>
      runCommand({ trackAs: "model pull", args, deps }, async (logger) => {
        const { runPull } = await import("./runPull.js");
        return runPull(args, deps, logger);
      }),
  });
