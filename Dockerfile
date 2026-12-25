# Build the React UI, validate the application, and download the pinned Cloud SQL Auth Proxy.
FROM node:24-bookworm-slim AS build
ARG CLOUD_SQL_PROXY_VERSION=2.28.4
WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && curl -fsSL -o /usr/local/bin/cloud-sql-proxy \
      "https://storage.googleapis.com/cloud-sql-connectors/cloud-sql-proxy/v${CLOUD_SQL_PROXY_VERSION}/cloud-sql-proxy.linux.amd64" \
    && chmod 0755 /usr/local/bin/cloud-sql-proxy \
    && apt-get purge -y --auto-remove curl \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund

COPY . .
RUN npm run lint
RUN npm test
RUN npm run build
RUN npm prune --omit=dev

# Node 24 supports stripping TypeScript types in the server entrypoint.
FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV PORT=3000
WORKDIR /app

COPY --from=build /usr/local/bin/cloud-sql-proxy /usr/local/bin/cloud-sql-proxy
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server.ts ./server.ts
COPY --from=build /app/services ./services
COPY --from=build /app/utils ./utils
COPY --from=build /app/routes ./routes
COPY --from=build /app/config ./config
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/src/db ./src/db
COPY --from=build /app/src/lib ./src/lib
COPY --from=build /app/src/middleware ./src/middleware
COPY --from=build /app/firebase-applet-config.json ./firebase-applet-config.json
COPY --from=build /app/dist ./dist

EXPOSE 3000
CMD ["npm", "start"]
