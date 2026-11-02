# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS build
WORKDIR /workspace
RUN npm install --global pnpm@11.25.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY app/console ./app/console
COPY packages ./packages
COPY tooling/build ./tooling/build
# pnpm-workspace.yaml patchedDependencies: --frozen-lockfile needs the patch files.
COPY patches ./patches
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --filter @repo/console... --frozen-lockfile --ignore-scripts
ARG CONSOLE_API_BASE_URL
ENV CONSOLE_API_BASE_URL=$CONSOLE_API_BASE_URL
ARG NEXT_PUBLIC_BASE_PATH=""
ENV NEXT_PUBLIC_BASE_PATH="${NEXT_PUBLIC_BASE_PATH}"
ENV NEXT_TELEMETRY_DISABLED=1
RUN STAYFLOW_BUILD_ENV=provided pnpm --filter @repo/console build

FROM node:22-alpine AS runtime
# The server runs node only; bundled package managers would ship their own advisories.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /workspace/app/console/.next/standalone ./
COPY --from=build --chown=node:node /workspace/app/console/.next/static ./app/console/.next/static
COPY --from=build --chown=node:node /workspace/app/console/public ./app/console/public
USER node
CMD ["node", "app/console/server.js"]
