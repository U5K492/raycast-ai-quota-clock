# AI Quota Clock

[English](README.md) · [脆弱性の報告](SECURITY.md) · [MIT ライセンス](LICENSE)

<img src="assets/quota.png" width="88" height="88" alt="使用率を表す 3 本のリング">

macOS 版 Raycast の検索画面で、Claude Code、Codex、Boundless の使用量とリセットまでの残り時間を確認できます。ウィジェットは 1 分ごとに更新をリクエストします。

![架空の使用率、利用額、リセットまでの時間を示す表示例](media/widget.svg)

## インストール方法

Mac にウィジェット対応の [Raycast](https://www.raycast.com/)、Git、Node.js 24、pnpm 12.15.0 を用意します。初期設定では 3 サービスとも有効です。追加する前に[使用量の取得先](#使用量の取得先)を確認し、使うサービスだけ準備してください。

初回更新から、ウィジェットはキーチェーンの `boundless-api-key` を読み、Boundless の API に送信します。Codex の認証と外部通信は Codex CLI が担います。Claude Code はローカルのキャッシュだけを読みます。

[GitHub Releases](https://github.com/U5K492/raycast-ai-usage/releases) で使うタグを選び、例の `v0.1.0` を置き換えてください。リリース前に main を試す場合は `--branch v0.1.0` を省きます。

```sh
git clone --branch v0.1.0 https://github.com/U5K492/raycast-ai-usage.git
cd raycast-ai-usage
sh scripts/install.sh
```

1. ビルドが終わったら Raycast の「Manage Widgets」で「AI Quota Clock」を追加する
2. ウィジェットを右クリックして「Configure Widget」を開き、使わないサービスをオフにする
   オフにしたサービスのコマンド実行と通信は止まる
3. 「Claude Code Window」で「Auto (5h first)」「5 hours」「Weekly」から表示する枠を選ぶ
   自動選択では 5 時間枠の使用率かリセット時刻が欠けていると週次枠を使う
   手動で選んだ場合はその枠だけを表示する

ビルド後に Ctrl+C を押すと、ファイルの変更監視が止まります。

## 更新方法

更新は手動です。変更監視を止め、GitHub で認証処理、通信先、依存パッケージの差分を確認します。リポジトリのルートで、次のタグを更新先に置き換えて実行してください。

```sh
sh scripts/update.sh v0.1.0
```

未コミットの変更や未追跡のファイルがあると更新は止まります。スクリプトは origin から指定したタグを取得し、その版に切り替えてインストールをやり直します。初回も更新時も `pnpm install --frozen-lockfile --ignore-scripts` のあとに `pnpm dev` を実行します。

## 使用量の取得先

| サービス | 準備するもの | 取得先 |
| --- | --- | --- |
| Claude Code | Claude Code で使用量を記録する [ccstatusline](https://github.com/sirmalloc/ccstatusline) | 全アカウントの `~/.cache/ccstatusline/usage-*.json` のうち最新のファイル。更新から 10 分以上たつと経過時間も表示 |
| Codex | ログイン済みで `account/rateLimits/read` に対応した Codex CLI | ローカルの app-server が返す主な使用枠。`~/.local/bin/codex`、`/opt/homebrew/bin/codex`、`/usr/local/bin/codex` の順に探す |
| Boundless | 期間終了日があるプランとキーチェーンのパスワード項目 `boundless-api-key` | `https://api.inference.boundless.network/v1/credits` に API キーを送り、使用額と残額から使用率を計算 |

Boundless を使う場合は「キーチェーンアクセス」でログインキーチェーンにパスワードを追加します。項目名を `boundless-api-key` にし、アカウント名とパスワード欄の API キーを入力してください。キーはソースコードやシェルの履歴に残さないでください。

「取得不可」と表示されたら、サービスの設定と選択した使用枠を確認してください。「更新待ち」はリセット時刻を過ぎたため、新しいデータを待っている状態です。Claude Code では ccstatusline がキャッシュを更新しているか確認してください。

## 開発時の確認方法

`pnpm typecheck`、`pnpm test`、`pnpm build` の順に実行します。テストは架空のデータを使うので認証情報は不要です。ビルド結果は `dist/` に出力します。認証処理の変更やサービスの追加の前に[脅威モデル](docs/THREAT_MODEL.md)を確認してください。
