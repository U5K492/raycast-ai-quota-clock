# AI Quota Clock

[日本語](README.ja.md) · [Security](SECURITY.md) · [MIT license](LICENSE)

<img src="assets/quota.png" width="88" height="88" alt="Three concentric usage rings">

See how much of your Claude Code, Codex, and Boundless quotas you have used and how long until each resets. The widget appears above the results in Raycast on macOS. It requests a refresh every minute.

Example with sample data

| Service | Used | Resets in |
| --- | ---: | ---: |
| Claude Code 5h | 37% | 2h 15m |
| Codex 7d | 42% | 1d 3h |
| Boundless | 25% ($25.13) | 2d 4h |

## Install from source

Use a Mac with [Raycast](https://www.raycast.com/) with Widgets support, Git, Node.js 24, and pnpm 12.15.0. All three sources start enabled. Review the [data sources](#data-sources) before adding the widget. Only set up the services you use.

```sh
git clone https://github.com/U5K492/raycast-ai-usage.git
cd raycast-ai-usage
pnpm install --frozen-lockfile --ignore-scripts
pnpm dev
```

1. Once the build succeeds, run **Manage Widgets** in Raycast and add **AI Quota Clock**.
2. Right-click the widget and choose **Configure Widget**. Turn off services you don't use. Disabled services make no requests and launch no processes.
3. Choose **Auto (5h first)**, **5 hours**, or **Weekly** under **Claude Code Window**. Auto picks the weekly quota when the five-hour reading is missing or incomplete. A manual selection stays on that window.

Press Ctrl+C in the terminal to stop watching for code changes. Run `pnpm dev` again after updating the source.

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
