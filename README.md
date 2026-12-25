# AI Quota Clock

[日本語](README.ja.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

<img src="assets/quota.png" width="88" height="88" alt="Three concentric usage rings">

See how much of your Claude Code, Codex, and Boundless quotas you have used and how long until each resets. The widget appears above the results in Raycast on macOS. It requests a refresh every minute.

![Widget preview with sample usage, cost and reset times](media/widget.svg)

## Install from source

Use a Mac with [Raycast](https://www.raycast.com/) with Widgets support, Git, Node.js 24, and pnpm 12.15.0. All three sources start enabled. Review the [data sources](#data-sources) before adding the widget. Only set up the services you use.

Starting with the first refresh, the widget reads `boundless-api-key` from Keychain and sends it to the Boundless API. Codex CLI handles its own authentication and network requests. Claude Code usage comes entirely from the local cache.

Choose a tag from [GitHub Releases](https://github.com/U5K492/raycast-ai-usage/releases) and replace `v0.1.0` below. To try main before the first release, omit `--branch v0.1.0`.

```sh
git clone --branch v0.1.0 https://github.com/U5K492/raycast-ai-usage.git
cd raycast-ai-usage
sh scripts/install.sh
```

1. Once the build succeeds, run **Manage Widgets** in Raycast and add **AI Quota Clock**.
2. Right-click the widget and choose **Configure Widget**. Turn off services you don't use. Disabled services make no requests and launch no processes.
3. Choose **Auto (5h first)**, **5 hours**, or **Weekly** under **Claude Code Window**. Auto picks the weekly quota when the five-hour reading is missing or incomplete. A manual selection stays on that window.

Press Ctrl+C after the build to stop watching for file changes.

## Updates

Updates are manual. Stop the watcher and review changes to credentials, network destinations and dependencies on GitHub. From the repository root, replace the example tag with your chosen release.

```sh
sh scripts/update.sh v0.1.0
```

The updater stops if you have uncommitted changes or untracked files. It fetches the requested tag from origin, checks it out in detached HEAD mode and runs the installer again. Both paths run `pnpm install --frozen-lockfile --ignore-scripts` followed by `pnpm dev`.

## Data sources

| Service | What you need | What the widget reads |
| --- | --- | --- |
| Claude Code | [ccstatusline](https://github.com/sirmalloc/ccstatusline) configured for Claude Code with usage data | The newest `~/.cache/ccstatusline/usage-*.json` across accounts. A cache age appears after 10 minutes. |
| Codex | A signed-in Codex CLI supporting `account/rateLimits/read` | The primary quota and window from the local app server. The widget tries `~/.local/bin/codex`, `/opt/homebrew/bin/codex`, then `/usr/local/bin/codex`. |
| Boundless | A plan with a reset date and a macOS Keychain generic password named `boundless-api-key` | The widget sends the key to `https://api.inference.boundless.network/v1/credits` and calculates the used share from the plan's used and remaining amounts. |

To set up Boundless, open **Keychain Access**, add a password item to the login keychain, set **Keychain Item Name** to `boundless-api-key`, enter your account name, and paste your API key into **Password**. Keep the key out of the source tree and shell history.

If a row shows **取得不可** (unavailable), check that service's setup and the selected window. **更新待ち** (waiting for an update) means the reset time has passed and a fresh reading is needed. For Claude Code, check whether ccstatusline is updating the cache.

## Development

Run `pnpm typecheck`, `pnpm test`, and `pnpm build`. Tests use synthetic data and require no provider credentials. The build writes to `dist/`. See the [threat model](docs/THREAT_MODEL.md) before changing credential handling or adding providers.
