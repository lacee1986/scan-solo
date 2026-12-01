FROM node:20-alpine AS base

# Install dependencies only when needed
FROM base AS deps
RUN apk add --no-cache python3 make g++
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

# libsql's native binding ships as a platform-specific optional dependency, so
# whether it gets installed depends on the platform the lockfile was generated
# on. Alpine needs the musl build; fail here rather than at container startup.
RUN ARCH="$(uname -m)"; \
    case "$ARCH" in \
      x86_64) LIBSQL_PKG="@libsql/linux-x64-musl" ;; \
      aarch64) LIBSQL_PKG="@libsql/linux-arm64-musl" ;; \
      *) echo "Unsupported architecture: $ARCH" && exit 1 ;; \
    esac; \
    if [ ! -d "node_modules/$LIBSQL_PKG" ]; then \
      npm install --no-save "$LIBSQL_PKG@$(node -p "require('./node_modules/libsql/package.json').version")"; \
    fi

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV DATA_DIR="/app/data"

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Create data directory with permissions
RUN mkdir -p /app/data && chown -R nextjs:nodejs /app/data

COPY --from=builder /app/public ./public

# Automatically leverage output traces to reduce image size
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

# Next's output tracing follows libsql/index.js but not the platform-specific
# binding it requires at runtime, so both are copied in whole. Only the musl
# binding is copied; the other platforms would add ~200MB of dead weight.
COPY --from=deps --chown=nextjs:nodejs /app/node_modules/libsql ./node_modules/libsql
COPY --from=deps --chown=nextjs:nodejs /app/node_modules/@libsql ./node_modules/@libsql

# Load the bindings now so a broken image fails the build instead of the deploy.
RUN node -e "require('libsql'); require('heic-convert'); console.log('native & external bindings load')"

USER nextjs

EXPOSE 3000

VOLUME ["/app/data"]

CMD ["node", "server.js"]
