# Joseph Raimi portfolio: Node.js app with a built-in content admin.
# For Docker/Railway-style hosts. (Vercel deploys app/ directly; see README.)
FROM node:24-alpine

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data

WORKDIR /app

# Dependencies first (cached between builds).
COPY app/package.json app/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY app/ ./

# Uploads live on a volume when Vercel Blob isn't configured (content is in Postgres).
# The volume also lets you mount an old /data (SQLite + uploads) to run the data migration.
RUN mkdir -p /data && chown -R node:node /data
VOLUME ["/data"]
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=4s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/ || exit 1

# Applies pending database migrations, then starts the server.
CMD ["node", "--disable-warning=ExperimentalWarning", "server.js"]
