# Polderhop

The game lives at `/polderhop/` and uses `POST /api/polderhop`. It runs in the portfolio container. Use the existing Redis configuration. The service needs GET, SET, ZCOUNT, ZRANGE, ZADD, EXPIRE and the fixed Lua compare-and-set script. Game keys use the separate `polderhop:` prefix. Include this prefix in future migrations. Keep the persistent seed when moving the service.

The Dutch calendar date and a server-side seed determine the six prompts. No cron job is needed. The timer starts on receiving the start or next request, with 750 ms of transport grace. One daily game per browser cookie. Practice draws six other questions. An opt-in score uses a generated pseudonym. There are no accounts or cross-device identity checks. Clearing cookies allows a new game. Game state and leaderboards expire after eight days of inactivity.

## Data

The compiled question data lives under backend only. Answer keys are normalized and stored as per-question SHA-256 digests. These are intended to prevent casual spoilers. They cannot guarantee secrecy of common words in a public repository. Never include the raw source module in a commit, static build or Docker context. To rebuild with the local source, run `node scripts/compile-polderhop.mjs polderhop/lib/bank.js`. Preserve existing question IDs for in-progress rounds. Avoid changing the active pool during a competition day.

The five distance levels reflect curated ordering, ranks and source order. They do not measure actual player frequencies.

- [CBS places and municipalities 2025](https://www.cbs.nl/nl-nl/cijfers/detail/86097NED) and [municipal population at the start of January 2025](https://dataportal.cbs.nl/detail/CBS/37230ned)
- [Dutch station names, September 2023](https://www.rijdendetreinen.nl/open-data/stations)
- [SVB names 2025](https://www.svb.nl/nl/pers-en-nieuws/nieuwsberichten/noor-en-noah-de-populairste-kindernamen-van-2025)
- [Elfstedentocht](https://elfstedentocht.frl/frl/route/), [KNVB](https://www.knvb.nl/node/70683), [OnsOranje](https://www.onsoranje.nl/teams/185184/uitslagen/wedstrijd/16478)
- [Efteling](https://www.efteling.com/nl/park/attracties/sprookjesbos/sprookjes), [FEBO](https://www.febo.nl/assortiment/), [Rijksoverheid](https://www.rijksoverheid.nl/regering/over-de-regering/kabinetten-sinds-1945), [Koninklijk Huis](https://www.koninklijkhuis.nl/onderwerpen/koninklijk-huis/geschiedenis/koningen-en-koninginnen)

## Verification

Run `node --test tests/polderhop.test.cjs`. For a browser test use `CI=true npm run build` then `KV_BACKEND=redis REDIS_URL=redis://127.0.0.1:6379 node deployment/server.cjs` with an isolated development Redis. Never submit synthetic scores to production.
