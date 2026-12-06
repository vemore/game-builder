# Multi-stage build of the game-builder monorepo (web + server).
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
COPY config ./config
COPY templates ./templates
COPY assets-tools ./assets-tools
COPY tools ./tools
RUN npm ci
RUN npm run build
# Keep only runtime dependencies for the final image.
RUN npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends git curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=8098 \
    HOST=0.0.0.0 \
    DATA_DIR=/data
WORKDIR /app
# Code stays root-owned and read-only for the app user; only /data is writable.
COPY --from=build /app /app
# Git identity for project commits (the 'node' user is uid 1000).
RUN git config --system user.name "Game Builder" \
 && git config --system user.email "studio@game-builder.local" \
 && git config --system --add safe.directory '*' \
 && mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8098
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8098/api/health || exit 1
CMD ["node", "apps/server/dist/main.js"]
