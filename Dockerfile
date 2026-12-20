# Wellbeing Assistance and Care: live backend, with the web app served at /.

# 1. Build the web app, pointed at the server that serves it.
FROM node:22-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY index.html vite.config.ts tsconfig.json ./
COPY public public
COPY src src
ENV VITE_API_URL=same-origin
RUN npx vite build

# 2. Server dependencies only.
FROM node:22-alpine AS deps
WORKDIR /app/server
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# 3. Runtime: Node runs the TypeScript directly, no build step.
FROM node:22-alpine
ENV NODE_ENV=production PORT=8080 WEB_DIR=../web
WORKDIR /app
COPY src/lib/types.ts src/lib/actions.ts src/lib/sync.ts src/lib/seed.ts src/lib/
COPY server/*.ts server/package.json server/
COPY --from=deps /app/server/node_modules server/node_modules
COPY --from=web /app/dist web
USER node
WORKDIR /app/server
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/api/health > /dev/null || exit 1
CMD ["node", "--disable-warning=ExperimentalWarning", "index.ts"]
