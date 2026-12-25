# GitHub Releases での配布手順

1. main で配布するコミットを確認し、`package.json` の version に合わせてタグを決める
2. 次のコマンドでタグだけを push する
3. [CI](https://github.com/U5K492/raycast-ai-usage/actions/workflows/ci.yml) でそのタグのバージョン照合、型チェック、テスト、ビルドがすべて通ったことを確認する
4. [Releases](https://github.com/U5K492/raycast-ai-usage/releases/new) で既存のタグを選び、変更点と導入手順へのリンクを添えて公開する
   認証処理や通信先が変わった場合は変更点に明記する

```sh
tag="v$(node -p "require('./package.json').version")"
sh scripts/check-release.sh "$tag" &&
git tag -a "$tag" -m "AI Quota Clock $tag" &&
git push origin "refs/tags/$tag"
```

CI の権限は読み取り専用です。タグを push しても GitHub Release は自動で公開されません。公開済みのタグは移動せず、修正時はバージョンを上げます。
