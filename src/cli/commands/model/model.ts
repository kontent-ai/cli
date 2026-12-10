import { styleStderr } from "../../log.js";
import type { RegisterCommand } from "../../types/yargs.js";
import { register as registerSnapshot } from "./snapshot/snapshot.js";

const subcommandsToRegister: ReadonlyArray<RegisterCommand> = [registerSnapshot];

export const register: RegisterCommand = (y, deps) =>
  y.command({
    command: "model",
    describe: "Content model commands",
    builder: (sub) =>
      subcommandsToRegister
        .reduce((current, registerSub) => registerSub(current, deps), sub)
        .demandCommand(1, styleStderr("red", "You need to provide a model subcommand."))
        .strict(),
    handler: () => {
      // parent command is a group; subcommands handle execution
    },
  });
