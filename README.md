# BAR TIMER — ポモドーロ・ビジュアルバータイマー

KingJim「ビジュアルバータイマー プラス VBT20」に着想を得た、ポモドーロ・テクニック実践用の Web タイマーです。**20 分割バー**で残り時間を可視化し、**作業↔休憩のリピート計測**（クラシックなポモドーロ）に対応します。

ビルド不要の純静的サイト（HTML + CSS + バニラ JS、依存ゼロ）。そのまま GitHub Pages で公開でき、オフラインでも動作します。

## 特徴

- **2 つのモード**
  - 通常計測：設定した時間を 1 回だけカウントダウン。
  - リピート計測（ポモドーロ）：作業 → 短い休憩 を繰り返し、N セットごとに長い休憩。フェーズは自動で次へ進みます。
- **設定可能**：作業 / 短い休憩 / 長い休憩の長さ、長休憩までのセット数、総セット数（通常計測の時間も）。設定は自動保存され、次回も復元します。
- **推奨値に戻す**：いつでも 25 / 5 / 15 分・4 セットごとの長休憩に戻せます。
- **テーマ**：OS のライト/ダーク設定に自動追従。ボタンで手動固定も可能。
- **画面スリープ防止**（Wake Lock）と**タブタイトルへの残り時間表示**で、ながら作業でも安心。
- **音は鳴りません**。完了時は画面表示で知らせます。

## 操作

- 開始 / 一時停止：`開始`ボタン または `Space`
- リセット（現フェーズを最初に戻す）：`リセット` または `R`
- スキップ（次フェーズへ）：`スキップ` または `S`

## ローカルで確認する

`localhost` で配信すると Wake Lock など secure context が必要な機能も動作します（Python は macOS に標準搭載）。

```sh
cd pomodoro_timer
python3 -m http.server
# ブラウザで http://localhost:8000/ を開く
```

## GitHub Pages で公開する

ビルド成果物はありません。ソース一式をそのまま公開します。

1. リポジトリを用意して push する。
   ```sh
   git init
   git add .
   git commit -m "Add BAR TIMER pomodoro app"
   git branch -M main
   git remote add origin https://github.com/<user>/<repo>.git
   git push -u origin main
   ```
2. GitHub のリポジトリで **Settings → Pages** を開く。
3. **Build and deployment → Source** を「**Deploy from a branch**」にし、Branch を `main` / フォルダ `/ (root)` に設定して保存。
4. 数十秒後、`https://<user>.github.io/<repo>/` で公開されます。

> アセットは相対パス（`./styles.css` / `./app.js`）で参照しているため、プロジェクトページ（サブパス配信）でも追加設定なしで動作します。

## ファイル構成

```
pomodoro_timer/
├── index.html   マークアップ
├── styles.css   スタイル（テーマ・20分割バー・LCD 表示）
├── app.js       タイマーエンジンと UI 制御
└── README.md
```
