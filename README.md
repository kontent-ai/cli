[![Stargazers][stars-shield]][stars-url]
[![MIT License][license-shield]][license-url]
[![Discord][discussion-shield]][discussion-url]

# Kontent.ai CLI

Command-line interface for [Kontent.ai](https://kontent.ai).

> [!WARNING]
> **Under active development.** The command surface is incomplete and may change
> between releases. More commands are added incrementally. Breaking changes may
> occur.

> [!IMPORTANT]
> **Looking for the previous CLI?** The content-migration and environment
> backup/restore commands from earlier `@kontent-ai/cli` versions are
> deprecated. That functionality now lives in
> [`@kontent-ai/data-ops`](https://github.com/kontent-ai/data-ops).

## Prerequisites

- [Node.js](https://nodejs.org) LTS or newer
- A [Kontent.ai](https://app.kontent.ai) account

## Installation

Run without installing:

```sh
npx @kontent-ai/cli@latest <command>
```

Or install globally to get the `kontent` command:

```sh
npm install -g @kontent-ai/cli
kontent <command>
```

Using `@latest` ensures you run the newest version.

## Authentication

Most commands require you to be signed in.

```sh
kontent login
kontent logout
```

## Commands

Run `kontent --help` for the full, always-current list.
Each command supports `--help` for its own options.

<!-- commands:start -->
| Command | Description |
| --- | --- |
| [`kontent dapi <endpoint>`](src/cli/commands/dapi/README.md) | Send a request to the Delivery API |
| [`kontent docs search <query>`](src/cli/commands/docs/search/README.md) | Search Kontent.ai Learn docs and API reference, ranked by relevance |
| [`kontent docs endpoint <query>`](src/cli/commands/docs/endpoint/README.md) | Show matching API endpoints: method, URL, parameters, responses, code samples |
| [`kontent docs object <query>`](src/cli/commands/docs/object/README.md) | Show matching API reference objects and their properties |
| [`kontent environment use <envId>`](src/cli/commands/environment/README.md) | Set the default environment used when --envId is omitted |
| [`kontent environment current`](src/cli/commands/environment/README.md) | Print the default environment ID |
| [`kontent environment clear`](src/cli/commands/environment/README.md) | Remove the default environment, making --envId required again |
| [`kontent login`](src/cli/commands/login/README.md) | Authenticate with Kontent.ai via Auth0 device flow |
| [`kontent logout`](src/cli/commands/logout/README.md) | Clear stored authentication tokens |
| [`kontent mapi <endpoint>`](src/cli/commands/mapi/README.md) | Send an authenticated request to the Management API |
| [`kontent model snapshot`](src/cli/commands/model/snapshot/README.md) | Take a snapshot of the environment's content model, the folder model generators and data-ops sync read |
| [`kontent project sample bootstrap`](src/cli/commands/project/sample/bootstrap/README.md) | Clone a sample app for an environment and wire its .env |
<!-- commands:end -->

`kontent model snapshot` writes a content model snapshot, the folder data-ops `sync snapshot`
writes. Its format, and how tools such as model generators read it, is in
[CONTENT_MODEL_SNAPSHOT.md](CONTENT_MODEL_SNAPSHOT.md).

## Global options

- `--logLevel`, `-ll` — detail level: `none`, `standard` (default), `verbose`
- `--verbose` — shortcut for `--logLevel verbose`
- `--configFile` — path to a JSON file with CLI parameters
- `--help`, `-h` / `--version`, `-v`

Everything the log level governs goes to stderr, and `none` silences errors along
with progress — a failed command is then visible only through its exit code. What
a command was asked to produce goes to stdout and is never gated by the log
level.

## Environment variables

Environment variables are read individually where they apply — they are not
mapped onto option names, so an unrelated `KONTENT_*` variable in your shell
never reaches the parser.

- `KONTENT_MAPI_KEY` — Management API key for [`kontent mapi`](src/cli/commands/mapi/README.md), used when `--mapiKey` is absent
- `DO_NOT_TRACK`, `KONTENT_DO_NOT_TRACK`, `KONTENT_TELEMETRY_DEBUG` — see [TELEMETRY.md](./TELEMETRY.md)

## Telemetry

The CLI collects anonymous usage data. See [TELEMETRY.md](./TELEMETRY.md) for details and opt-out.

## Contributing

Contributions are welcome. See [`CONTRIBUTING.md`](./CONTRIBUTING.md) for details.

## License

Distributed under the MIT License. See [`LICENSE.md`](./LICENSE.md).

<!-- MARKDOWN LINKS & IMAGES -->
[stars-shield]: https://img.shields.io/github/stars/kontent-ai/cli.svg?style=for-the-badge
[stars-url]: https://github.com/kontent-ai/cli/stargazers
[license-shield]: https://img.shields.io/github/license/kontent-ai/cli.svg?style=for-the-badge
[license-url]: https://github.com/kontent-ai/cli/blob/master/LICENSE.md
[discussion-shield]: https://img.shields.io/discord/821885171984891914?color=%237289DA&label=Kontent%2Eai%20Discord&logo=discord&style=for-the-badge
[discussion-url]: https://discord.com/invite/SKCxwPtevJ
