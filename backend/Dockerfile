# ============================================================================
#  Life Quest — Backend (NestJS) production image
#  Multi-stage build:  base → build → prod-deps → runtime
#  - Node 22 Alpine plus OpenSSL, which Prisma's engines link to
#  - Runs as a non-root user, on a read-only root filesystem
#  - Ships only production dependencies, the compiled app and the Prisma schema
# ============================================================================

# ──────────────────────────────── 0. base ──────────────────────────────────
FROM node:22-alpine AS base
RUN apk add --no-cache openssl

# ─────────────────────────────── 1. build ──────────────────────────────────
# Full dependency tree; also the target of the dev compose override.
FROM base AS build
WORKDIR /app

# Manifests first, to reuse the install layer while only sources change.
COPY package*.json ./
COPY prisma ./prisma
RUN npm ci && npx prisma generate

COPY . .
RUN npm run build

# ───────────────────────────── 2. prod-deps ────────────────────────────────
# Drops devDependencies, keeps the generated Prisma client.
FROM build AS prod-deps
RUN npm prune --omit=dev && npx prisma generate

# ─────────────────────────────── 3. runtime ────────────────────────────────
FROM base AS runtime
WORKDIR /app

RUN addgroup -g 1001 -S nodejs && adduser -u 1001 -S nestjs -G nodejs

ENV NODE_ENV=production \
    PORT=3000

# Owned by root: the app itself can't modify its code.
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# Schema + migrations, for `prisma migrate deploy` at deploy time.
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/package.json ./package.json

USER nestjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
    CMD wget --no-verbose --tries=1 --spider "http://127.0.0.1:${PORT}/health" || exit 1

# The worker overrides this with `node dist/worker.js`, the migration job with
# `node_modules/.bin/prisma migrate deploy`.
CMD ["node", "dist/main.js"]
