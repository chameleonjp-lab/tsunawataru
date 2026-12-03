# ツナワタル

スーツ姿で一輪車に乗り、山あいの綱を渡る距離ゲームです。体が傾いた方向の反対側をタップしてください。立て直すと再び進みます。

[ゲームを開く](https://chameleonjp-lab.github.io/tsunawataru/) · [要件](docs/requirements.md) · [人物と一輪車](docs/model-design.md) · [実装計画](docs/implementation-plan.md) · [動作確認](docs/verification.md)

Node.js 24 で `npm ci` の後、`npm run dev` で起動します。`npm test` は物理の再現試験、`npm run build` は型検査と配布ファイルの生成です。一輪車は `node scripts/build-unicycle.mjs` で再生成できます。

PRではテストとビルドを実行します。変更を `main` にマージすると、検査した配布ファイルを GitHub Pages に公開します。公開された版の番号を照合し、ゲームの開始・結果表示・再戦も自動で確認します。
