# syntax=docker/dockerfile:1.19
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

FROM deps AS words
COPY scripts/compile-wordlee.cjs ./scripts/
RUN node scripts/compile-wordlee.cjs /app/wordlee.json

# Keep frontend inputs independent of server-only changes. Root config,
# scripts, src and public assets remain in the context. If a future frontend
# starts importing an excluded directory, the build must fail rather than
# silently use stale server code.
FROM deps AS frontend
COPY --exclude=backend --exclude=api --exclude=deployment --exclude=tests . .
RUN test ! -e backend && test ! -e api && test ! -e deployment && test ! -e tests \
    && CI=true npm run build && test -s build/404.html

# The complete checkout (including tests and private game data) and generated
# Word-Lee dictionary are available here. Gate tests on the frontend stage to
# avoid running frontend compilation and the full test suite simultaneously.
FROM deps AS verified
COPY . .
COPY --from=words /app/wordlee.json ./backend/wordlee/wordlee.json
COPY --from=frontend /app/build/404.html /tmp/portfolio-frontend-check.html
RUN test -s /tmp/portfolio-frontend-check.html && node --test scripts/redis-fixture.cjs tests/*.test.cjs

FROM deps AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000 TZ=UTC
COPY --from=frontend --chown=node:node /app/build ./build
COPY --chown=node:node public/polderhop/matching.mjs ./public/polderhop/matching.mjs
COPY --chown=node:node api ./api
COPY --from=verified --chown=node:node /app/backend ./backend
COPY --chown=node:node deployment/server.cjs ./deployment/server.cjs
USER node
EXPOSE 3000
HEALTHCHECK --interval=45s --timeout=5s --start-period=10s --retries=3 CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>{if(!r.ok||r.headers.get('content-type')?.includes('json')!==true)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["node", "deployment/server.cjs"]

