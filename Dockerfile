# =============================================================
# QualiBytesShop - application image (multi-stage build)
#
# Stage 1 installs all dependencies and builds the Next.js app.
# Stage 2 copies only the standalone output, so the final image
# contains no source code, no dev dependencies and no build tools.
# =============================================================

# ---------- Stage 1: build ----------
FROM node:22-alpine AS builder

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Copy only the package files first, so Docker can cache the
# dependency layer until package.json / package-lock.json change.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---------- Stage 2: run ----------
FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

# The official Node image already contains a non-root user called "node"
# (uid 1000). Files are owned by it and the app runs as it.
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public

USER node

EXPOSE 3000

# Docker / Docker Compose health status (Kubernetes uses its own probes)
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
