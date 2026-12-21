# syntax=docker/dockerfile:1
FROM node:20-slim AS base

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git && rm -rf /var/lib/apt/lists/*

# Preserve relative layout so ../../src/shared/types resolves identically locally and in Docker
COPY container/package.json container/package-lock.json ./container/
RUN npm --prefix container ci --omit=dev

COPY src/shared ./src/shared
COPY container/tsconfig.json ./container/tsconfig.json
COPY container/src ./container/src

WORKDIR /app/container

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

CMD ["npx", "tsx", "src/server.ts"]
