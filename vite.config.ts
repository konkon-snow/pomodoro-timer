import { defineConfig } from "vite";

// GitHub Pages のプロジェクトページ（/<repo>/ 配下）でも動くよう、アセットを相対パスで出力する。
// リポジトリ名に依存せず、元アプリの相対パス参照の方針とも一致する。
export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    target: "es2022",
  },
});
