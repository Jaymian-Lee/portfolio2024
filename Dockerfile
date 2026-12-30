# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM deps AS build
COPY . .
RUN node --test scripts/redis-fixture.cjs tests/polderhop.test.cjs tests/polderhop-players.test.cjs tests/polderhop-account.test.cjs tests/polderhop-progress.test.cjs tests/polderhop-domain.test.cjs && CI=true npm run build && test -s build/404.html

FROM node:24-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000 TZ=UTC
COPY --from=build --chown=node:node /app/build ./build
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node api ./api
COPY --chown=node:node backend ./backend
COPY --chown=node:node deployment/server.cjs ./deployment/server.cjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=45s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>{if(!r.ok||r.headers.get('content-type')?.includes('json')!==true)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node", "deployment/server.cjs"]

