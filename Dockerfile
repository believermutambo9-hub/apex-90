# Build the React UI and prepare the complete Node API runtime.
FROM node:24-bookworm-slim AS build
WORKDIR /app

COPY package.json ./
RUN npm install --include=dev --no-audit --no-fund

COPY . .
RUN npm run build
RUN npm run test:storage-driver
RUN npm prune --omit=dev

# Node 24 supports the TypeScript modules used by the server at runtime.
FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV PORT=3000
WORKDIR /app

# libsql's native SQLite client needs the system CA bundle to validate Turso TLS.
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*

COPY --from=build /app/package.json ./package.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server.ts ./server.ts
COPY --from=build /app/services ./services
COPY --from=build /app/src ./src
COPY --from=build /app/routes ./routes
COPY --from=build /app/utils ./utils
COPY --from=build /app/config ./config
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/data ./seed
COPY --from=build /app/dist ./dist
COPY --from=build /app/firebase-applet-config.json ./firebase-applet-config.json

# Local Turso embedded-replica files are disposable; durable records live in Turso Cloud.
RUN mkdir -p /app/data

EXPOSE 3000
CMD ["npm", "start"]
