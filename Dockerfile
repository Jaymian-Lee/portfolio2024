# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM deps AS words
COPY scripts/compile-wordlee.cjs ./scripts/
RUN node scripts/compile-wordlee.cjs /app/wordlee.json

FROM deps AS build
COPY . .
COPY --from=words /app/wordlee.json ./backend/wordlee/wordlee.json
RUN node --test scripts/redis-fixture.cjs tests/*.test.cjs && CI=true npm run build && test -s build/404.html

FROM deps AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000 TZ=UTC
COPY --from=build --chown=node:node /app/build ./build
COPY --chown=node:node public/polderhop/matching.mjs ./public/polderhop/matching.mjs
COPY --chown=node:node api ./api
COPY --from=build --chown=node:node /app/backend ./backend
COPY --chown=node:node deployment/server.cjs ./deployment/server.cjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=45s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>{if(!r.ok||r.headers.get('content-type')?.includes('json')!==true)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node", "deployment/server.cjs"]

