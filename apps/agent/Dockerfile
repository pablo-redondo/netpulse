# Se construye desde la raíz del repo:
#   docker build -f apps/agent/Dockerfile -t netpulse-agent .
FROM node:22-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared-types packages/shared-types
COPY packages/checks packages/checks
COPY apps/agent apps/agent
RUN pnpm install --frozen-lockfile --filter "@netpulse/agent..."
RUN pnpm --filter @netpulse/agent build

# La imagen final solo lleva Node y un fichero: sin node_modules ni pnpm.
FROM node:22-alpine
WORKDIR /app
COPY --from=build /repo/apps/agent/dist/agent.js ./
ENV NETPULSE_DATA_DIR=/data
RUN mkdir /data && chown node:node /data
VOLUME /data
USER node
CMD ["node", "agent.js"]
