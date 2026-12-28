FROM node:24-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Baked into the build: the site name and where the rewrites send /api in development.
ARG NEXT_PUBLIC_SITE_NAME=Aetha
ARG API_INTERNAL_URL=http://backend:8080
ENV NEXT_PUBLIC_SITE_NAME=$NEXT_PUBLIC_SITE_NAME API_INTERNAL_URL=$API_INTERNAL_URL
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Caddy keeps a connection for two minutes. If this end closed first, now and then a request
# would run into the closing connection and fail.
ENV KEEP_ALIVE_TIMEOUT=130000
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
    CMD wget -qO /dev/null http://127.0.0.1:3000/icon.svg || exit 1
CMD ["node", "server.js"]
