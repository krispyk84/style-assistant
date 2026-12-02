# Vesture backend — production image for self-hosted deployment (Synology NAS).
#
# Build context is this `backend/` directory (not the repo root):
#   docker build --platform linux/amd64 -f Dockerfile -t vesture-api:<tag> .
#
# linux/amd64 is required — see self-hosting/docs/HANDOFF.md §CPU architecture.
# If building on an Apple Silicon Mac, the --platform flag above is mandatory
# (Docker will otherwise happily build an arm64 image that cannot run on the
# NAS's Celeron J4125).
#
# Dev dependencies are intentionally NOT pruned from the final image: the
# `prisma` CLI (a devDependency) is required at container start by
# `npm run start:migrate` (`prisma migrate deploy && node dist/index.js`) —
# this mirrors exactly how the existing Render deployment runs today
# (render.yaml's buildCommand uses `npm install --include=dev` and Render
# never prunes afterwards either). Disk is not the constrained resource on
# the target NAS (8TB free); RAM is — and unused devDependencies sitting on
# disk cost nothing at runtime.

FROM node:20-bookworm-slim AS base
WORKDIR /app
# openssl is required by Prisma's query engine (debian-openssl-3.0.x target);
# ca-certificates is required for outbound HTTPS to OpenAI.
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# ── deps: install once, reused by both the build and runtime stages ──────────
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --include=dev

# ── build: compile TypeScript + generate the Prisma client ───────────────────
FROM deps AS build
COPY prisma ./prisma
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
COPY scripts ./scripts
COPY style-guides ./style-guides
RUN npm run build

# ── runtime ────────────────────────────────────────────────────────────────
FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/style-guides ./style-guides
COPY package.json ./

# Local-disk image storage mount point (bind-mounted by Compose in production;
# see self-hosting/docker/docker-compose.*.yml). Created + owned by the
# non-root `node` user (uid 1000 in this base image) up front so the bind
# mount only needs to be writable by that uid on the host — see
# self-hosting/docs/HANDOFF.md §Volumes for the exact `chown` Atlas must run
# on the NAS before first start.
RUN mkdir -p /app/uploads && chown -R node:node /app
USER node

EXPOSE 4000

# Lightweight liveness check using Node's built-in fetch (no extra OS package
# needed). Hits the existing GET /health endpoint (backend/src/modules/health)
# — process-liveness only, no DB round-trip, matching its documented contract.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4000) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Runs `prisma migrate deploy` before booting — identical to today's Render
# startCommand, so migrations are applied automatically on every container
# start/restart against whichever Postgres DATABASE_URL points at.
CMD ["npm", "run", "start:migrate"]
