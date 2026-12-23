# Portfolio migration to Contabo / Dokploy

Compatibility base: `5969ce3b45a118040ab6644ad76028df0c07058b`. This adds a container entrypoint around the same production API dispatcher and generated static pages. It does not use `server.js` or change the frontend, routes, WordLee storage schema, or provider behavior. The .dockerignore prevents local env/key files from entering the build context.

## Offline verification

Run `node --test tests/contabo-parity.test.cjs` (Node 24). The suite uses pinned API source, a synthetic disk-backed Upstash REST fixture, and generated-test HTML only. No real provider requests occur. The fixture emulates only REST operations exercised in the tests; it is not a real Redis instance. An in-test listener restart, recreated route module cache and disk re-read prove the wrapper is not relying on its own leaderboard state. A real container build and local image smoke are still required.

After the approved image is built in a separate environment, verify both locales, canonicals, 301/307/308/404 semantics, static JS/images/media, deep links, spellcheck in both languages and the production OpenAI SDK using an isolated mock. The actual container must serve generated `404.html` without SPA fallback or OpenAI/YouTube keys at build time. Confirm CI rendering generated its expected static route and Open Graph outputs. The image defaults to Node 24, port 3000 and UTC; check the Vercel Node setting before rollout.

## Runtime settings and state parity

Set `KV_REST_API_URL` and `KV_REST_API_TOKEN` to the **same current Upstash instance** (private runtime secrets, never build args or logs); do not provision another database or turn on the fallback in `server.js`. Set the existing runtime values for `OPENAI_API_KEY`, `OPENAI_MODEL=gpt-4.1-nano`, `YOUTUBE_API_KEY`, `YOUTUBE_HANDLE`, `YOUTUBE_CHANNEL_ID` and `STREAM_CHANNEL` as applicable. Missing KV produces known compatibility-mode behavior, not a viable deployment. The legacy `/api/health` result indicates configuration was present, not that the store is reachable. Gate on securely verifying the configured database identity and authenticated connectivity (e.g. `PING`), without exposing keys or reading real player rows.

Use a separate test-only Redis instance where integration testing is required; run a synthetic submission with case changes, confirm exactly one member and one history row, restart the application and re-read. Test both wrapped and documented array pipeline responses: the pinned stream source expects the wrapped shape, so array results can make stream write responses report failure after writes already occurred. Treat a provider-shape correction as an explicitly reviewed separate compatibility fix, not a retry or a data migration. Do not send test messages, scores or YouTube sync requests to the production store. Untrusted public mutation behavior in the source is unchanged here; handle any hardening separately to avoid silently breaking working clients.

## Cutover and rollback

1. Only after Woonproblemen is fully live/verified and the portfolio rollout is approved, stage the image with isolated synthetic configuration. Use restricted preview routing and no public indexing.
2. Keep Vercel deployment and both names available for rollback. Record current DNS, including TTL, mail and verification records (do not change MX, DKIM/SPF/DMARC, TXT or nameservers). Confirm final TLS, forwarding, proxy headers, static compression, and integrity with host-based HTTPS routing before DNS.
3. Switch only the approved web DNS records once the correct existing datastore and end-to-end checks are confirmed. Confirm `jaymian-lee.nl` stays a 307 to the matching path and query at `www.jaymian-lee.nl`. Verify public health, static assets, canonicals and missing routes without writing any tests to live APIs. Monitor errors and partner/provider failures.
4. On any incompatibility or store identity issue, revert only the changed web DNS to recorded values and retain Vercel as rollback. No KV copy or reconciliation is needed if both hosts used the same database throughout.
