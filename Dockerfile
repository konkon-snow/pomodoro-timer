# ローカル開発・ビルド用。ソースはバインドマウント、node_modules と pnpm store は
# volume に置く。依存インストールはイメージに焼かず、
# `docker compose run --rm app pnpm install` で volume 上に行う。
FROM node:22-alpine
RUN corepack enable
WORKDIR /app
EXPOSE 5173
CMD ["pnpm", "dev", "--host", "0.0.0.0"]
