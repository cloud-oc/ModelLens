FROM node:22-bookworm-slim AS frontend
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY src ./src
COPY vite.config.ts tsconfig.json ./
COPY index.html ./
RUN pnpm build

FROM rust:1-bookworm AS server
RUN apt-get update && apt-get install -y pkg-config libssl-dev libgtk-3-dev libwebkit2gtk-4.1-dev && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY src-tauri ./src-tauri
RUN cargo build --manifest-path src-tauri/Cargo.toml --release

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y ca-certificates libwebkit2gtk-4.1-0 libgtk-3-0 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=frontend /app/dist ./dist
COPY --from=server /app/src-tauri/target/release/model-lens ./model-lens
ENV MODEL_LENS_WEB=1
ENV MODEL_LENS_DIST_DIR=/app/dist
ENV MODEL_LENS_DATA_DIR=/app/data
ENV MODEL_LENS_HOST=0.0.0.0
ENV MODEL_LENS_PORT=1420
EXPOSE 1420
VOLUME ["/app/data"]
ENTRYPOINT ["./model-lens"]
