# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY collector/package.json collector/package.json
RUN npm ci --no-audit --no-fund
COPY collector collector
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PULSE_DB=/data/pulse.db \
    PULSE_PUBLIC_DIR=/data/public-data \
    PULSE_BACKUP_DIR=/data/backups \
    PULSE_PORT=8080
RUN groupadd --system --gid 10001 pulse \
  && useradd --system --uid 10001 --gid pulse --home-dir /app --shell /usr/sbin/nologin pulse
WORKDIR /app
COPY --from=build --chown=pulse:pulse /app/package.json /app/package-lock.json ./
COPY --from=build --chown=pulse:pulse /app/node_modules ./node_modules
COPY --from=build --chown=pulse:pulse /app/collector/dist ./collector/dist
COPY --from=build --chown=pulse:pulse /app/collector/package.json ./collector/package.json
COPY --chown=pulse:pulse config ./config
RUN mkdir -p /data && chown --recursive pulse:pulse /data
USER pulse
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:8080/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
ENTRYPOINT ["node", "collector/dist/cli/index.js", "serve"]
