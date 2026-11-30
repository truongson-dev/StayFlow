# The application was built and tested by CI. No dependency install or rebuild here.
FROM node:22-alpine@sha256:0e1754758c2df4cfa3e68d59e2e1b7374bb7fd9ea6328eaaacf15cc934af8202
# The server runs node only; bundled package managers would ship their own advisories.
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /opt/yarn-* \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg
ARG APP
ENV APP=$APP NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --chown=node:node app/${APP}/.next/standalone ./
COPY --chown=node:node app/${APP}/.next/static ./app/${APP}/.next/static
USER node
CMD ["sh", "-c", "exec node app/$APP/server.js"]
