# Build stage: installs all dependencies (better-sqlite3 compiles here) and builds the Astro server.
FROM node:24-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Runtime stage: production dependencies only. Data lives in /data (a persistent volume).
FROM node:24-bookworm
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4321 \
    DATABASE_PATH=/data/gymapp.db \
    SECURE_COOKIES=true
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/drizzle ./drizzle
RUN mkdir -p /data && chown -R node:node /data
# /data is a persistent volume: Railway mounts its own volume, a VPS mounts one with -v (see README).
# Runs as root: Railway and most VPS volumes are mounted root-owned, so a non-root user cannot write the
# SQLite file there. The container is single-purpose and the database is the only writable path.
EXPOSE 4321
CMD ["node", "dist/server/entry.mjs"]
