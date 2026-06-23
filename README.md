# ポモドーロ・タイマー

KingJim「ビジュアルバータイマー プラス VBT20」に着想を得た、ポモドーロ・テクニック実践用の Web タイマーです。**20 分割の4色バー**（左から 赤→黄→緑→青）で残り時間を可視化し、作業 → 休憩を自動で繰り返します。

Vite + TypeScript で構築し、GitHub Actions で自動ビルドして GitHub Pages に公開します。

## 特徴

- **ポモドーロ計測**：作業 → 短い休憩 を繰り返し、N セットごとに長い休憩。フェーズは自動で次へ進みます。
- **実機 VBT20 ライクな4色バー**：残り時間を 20 分割の4色目盛り（左から 赤→黄→緑→青、中間は橙・水色へ滑らかに補間）で表示。バーは右（青）から減り、残りが少なくなるほど赤（左）が最後まで残ります。
- **設定可能**：作業 / 短い休憩 / 長い休憩の長さ、長休憩までのセット数、総セット数。設定は自動保存され、次回も復元します。
- **推奨値に戻す**：いつでも 25 / 5 / 15 分・4 セットごとの長休憩に戻せます。
- **テーマ**：OS のライト/ダーク設定に自動追従。ボタンで手動固定も可能。
- **画面スリープ防止**（Wake Lock）と**タブタイトルへの残り時間表示**で、ながら作業でも安心。
- **音は鳴りません**。完了時は画面表示で知らせます。

## 操作

- 開始 / 一時停止：`開始`ボタン または `Space`
- リセット（セッションを最初から始め直す）：`リセット` または `R`
- スキップ（次フェーズへ。全セット完了後は無効）：`スキップ` または `S`

## 開発（Docker）

依存はローカルに直接入れず、Docker 内で完結させます。

```sh
# 依存インストール（pnpm-lock.yaml を生成）
docker compose run --rm app pnpm install

# 開発サーバー（HMR）: http://localhost:5173/
docker compose up

# 本番ビルド（dist/ を生成）
docker compose run --rm app pnpm run build

# ビルド成果物のプレビュー
docker compose run --rm app pnpm run preview --host 0.0.0.0
```

## GitHub Pages で公開する

`main` ブランチへの push で GitHub Actions が自動ビルド & デプロイします。

1. リモートを設定して push する。
   ```sh
   git remote add origin https://github.com/<user>/<repo>.git
   git push -u origin main
   ```
2. GitHub のリポジトリで **Settings → Pages** を開く。
3. **Build and deployment → Source** を「**GitHub Actions**」に設定する。
4. 以降、`main` への push ごとに `.github/workflows/deploy.yml` がビルドして
   `https://<user>.github.io/<repo>/` に公開します。

> Vite の `base: "./"` で相対パス出力にしているため、プロジェクトページ（サブパス配信）でも追加設定なしで動作します。

## 技術構成

```
pomodoro_timer/
├── index.html                   エントリ（FOUC 防止スクリプト + マークアップ）
├── src/
│   ├── main.ts                  タイマーエンジンと UI 制御（TypeScript）
│   └── styles.css               スタイル（テーマ・20分割バー・LCD 表示・dialog）
├── vite.config.ts               Vite 設定（base: "./"）
├── tsconfig.json                TypeScript 設定（strict）
├── package.json
├── Dockerfile / compose.yaml    ローカル開発・ビルド環境
└── .github/workflows/deploy.yml Pages への自動デプロイ
```

依存ライブラリはゼロ（ビルドは Vite + TypeScript のみ、ランタイム依存なし）。配色は CSS `light-dark()` + OKLCH で管理し OS のテーマに追従、設定ダイアログ等はネイティブ `<dialog>`（`closedby` で背景クリック閉じ、Safari はフォールバック実装）。カウントダウンは絶対時刻からの drift 補正付き `setTimeout` で 1 秒ごとに壁時計へ再同期するため、バックグラウンド復帰後もズレません。画面スリープ防止に Wake Lock、残り時間は `role="progressbar"` で支援技術にも露出し、`prefers-reduced-motion` と初期表示のちらつき（FOUC）防止にも対応しています。

## クレジット

アイコンは [Font Awesome Free](https://fontawesome.com/) (CC BY 4.0) を使用しています。
