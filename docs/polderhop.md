# Polderhop

Play at [Polderhop](https://polderhop.jaymian-lee.nl/) (locally at `/polderhop/`) via `POST /api/polderhop`. The app uses the portfolio's configured Redis connection. Include `polderhop:` in future migrations. Keep the persistent daily seed. The fixed Lua compare-and-set script uses GET, SET, EXPIRE, ZADD and HINCRBY. The aggregate reads need HGETALL, ZCARD, ZCOUNT and ZRANGE.

## Production routing checks

- For a performance release, request the homepage, Word-Lee and Polderhop with `Accept-Encoding: br`. Expect Brotli HTML and compare the inline game's `data-src` and `data-href` fingerprints with the production image. Verify the Word-Lee keyboard and play a guest practice turn without submitting a leaderboard score.
- Check that `/polderhop/` on the apex and www hosts returns a 308 to `https://polderhop.jaymian-lee.nl/` and preserves the query string. Start from both Lab pages and verify that `?lab=en` returns to `/lab` and the Dutch link returns to `/nl/lab`.
- Keep `https://www.jaymian-lee.nl/polderhop/passkey.html` available for the original passkey prompt. The game subdomain handles the challenge and session. The portfolio also loads the pilot and balloon from its own `/polderhop/` assets.

## Rules and privacy

- Amsterdam midnight determines the day. Seven categories rotate independently. All daily players see the same questions in the same order. Practice avoids today's prompts.
- Thirty seconds per prompt. Unrecognized answers keep the same deadline. Tab requests one suggestion after three characters. A unique single-edit correction requires a second submission. The server accepts only an exact normalized answer or alias.
- The six bands award 10, 20, 35, 50, 70 and 100 points. A perfect flight reaches 7,000 metres. Older saved games retain their original scale. Editorial tiers estimate spontaneous recall among Dutch-speaking players around 18–35. Chart appearances, recency and availability inform this estimate. Actual guesses are counted separately.
- Completed flights contribute to the daily score distribution and per-question counts once. Practice never contributes. The percentage is the fraction of all other complete flights strictly below the player's score, excluding ties from the numerator. The report distinguishes the maximum-point example from the least frequent submitted answers. It does not expose a list before the finish.
- A public nickname is optional. Public ranks compare named players. Anonymous scores are included in the daily record. Game state and daily aggregates expire after eight days of inactivity. Clearing cookies allows a new game.

## Local practice

- Each started flight reserves its seven question IDs. The browser sends the round count and the last 30 sets of IDs with the next deck request. Preloading alone never advances the rotation. Each theme uses a shuffled cycle, with at least nine intervening flights before a repeat for the current pools. Similar prompts are spaced out when alternatives remain. The server always excludes today's daily questions first.
- The home screen preloads one seven-question practice deck after status, with a second deck fetched near the end of a flight. Data saver skips speculative downloads. Only practice prompts outside the current daily route are eligible. The client keeps the deck in memory and discards completed questions.
- Both runtimes use `public/polderhop/matching.mjs`. Practice uses a local 30-second deadline, so recognition, scoring, timeout and next work without a connection once the deck has loaded. Daily prompts, deadlines, examples and scores remain server-controlled.
- A server-issued ticket expires after one hour and is bound to the browser and account. At landing the server checks seven normalized answers against the issued questions and recomputes points. A single conditional write records the practice medal progress and a receipt. Replays never award a second flight. The client retries on reconnect while the tab is open. The receipt contains no answers.
- The playground expansion includes names of games from [Het Spelenboek](https://www.spelenboek.nl/renspelen/tikspelen/).

## Data

Run `node scripts/compile-polderhop.mjs polderhop/lib/plus.js` with the private editorial source and local snapshots to regenerate both server files. Do not copy the source to the public repository, browser or Docker build context. The binary format does not guarantee confidentiality to readers of the public Git repository.

From 1 January 2027 the daily route uses the expanded pools. New IDs from 146 onward belong in the corresponding theme group in the compiler input. Practice uses these pools immediately.

The compiler appends dictionary IDs and checks the existing route order, alias weights and six tiers. An optional per-question `previous` map records just the weights that changed on the rollout day. Use the existing Amsterdam day and pre-release weights when updating a live day. Practice and subsequent days use the revised tiers. Keep old display names as aliases when merging entries so previously submitted counters can be resolved. No score, leaderboard or player record is rewritten.

The public [source notes](../public/polderhop/bronnen.html) list the source editions and contributors. Store only reviewed normalized variants in the compiled file. Test representative positive, negative and ambiguous inputs, then run `node scripts/benchmark-runtime.cjs --suggestions-only` to check lookup performance.

- [Nederlandse Top 40](https://www.top40.nl/bijzondere-lijsten/top-100-nederlands-product-10s), [Kindertelevisie, Beeld & Geluid](https://wiki.beeldengeluid.nl/index.php/Canon_van_de_Nederlandse_kindertelevisie), [EU member states](https://european-union.europa.eu/principles-countries-history/eu-countries_nl)

- [CBS places and municipalities 2025](https://www.cbs.nl/nl-nl/cijfers/detail/86097NED) and [municipal population at the start of January 2025](https://dataportal.cbs.nl/detail/CBS/37230ned)
- [Elfstedentocht](https://elfstedentocht.frl/frl/route/), [KNVB](https://www.knvb.nl/node/70683), [OnsOranje](https://www.onsoranje.nl/teams/185184/uitslagen/wedstrijd/16478)

- [Efteling](https://www.efteling.com/nl/park/attracties/sprookjesbos/sprookjes), [Rijksoverheid](https://www.rijksoverheid.nl/regering/over-de-regering/kabinetten-sinds-1945)

## Verification

Run `node --test tests/polderhop.test.cjs`. For a browser test use `CI=true npm run build` then `KV_BACKEND=redis REDIS_URL=redis://127.0.0.1:6379 node deployment/server.cjs` with an isolated development Redis. Never submit synthetic scores to production.


## Accounts

Polderhop has its own self-hosted Supabase Auth project. Set `POLDERHOP_AUTH_URL` to the private GoTrue endpoint from the Portfolio service. Email/password signup is enabled with auto-confirmation; there is no verification/recovery email flow. Login uses email and password; username is the unique public nickname across all sign-in methods (login still uses email). Redis reserves normalized names atomically with the hashed account identity, including the legacy passkey namespace; names differing only in case or NFKC normalization cannot coexist. Existing conflicts retain the first established owner and other accounts can choose a new name without losing progress. Passwords are never stored in the browser or portfolio logs. Access/refresh credentials are secure HttpOnly SameSite=Strict cookies scoped to the Polderhop API, refreshed through Supabase; only a verified Supabase UUID determines the Redis player ID. The existing guest rankings, passkey logins and account-day binding remain intact. When a new account is created, the current guest flight may be claimed once. Account-linked flights use the existing eight-day game retention. Auth is never exposed directly to the internet, and no service-role key is needed by the website.

### Google login
Enable `GOTRUE_EXTERNAL_GOOGLE_ENABLED=true` and set `GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID` on the Polderhop Auth service to the public Web client ID in `backend/polderhop/account.js`. Register the origins `https://polderhop.jaymian-lee.nl` and `https://www.jaymian-lee.nl` in Google Auth Platform. The Google Identity Services button returns an ID token. Supabase verifies the token through the private `/token?grant_type=id_token` route. Keep nonce validation enabled. The browser receives a nonce hash and the API consumes a single-use HttpOnly challenge within ten minutes. There is no authorization code exchange, public callback, or client secret in the application.

Because existing password accounts are auto-confirmed, the game requires proof of the existing password the first time a Google identity resolves to such an account. The five-minute link challenge must match the same verified Supabase UUID. New Google players receive a stable alias and can pick a public name once. Google profile data never supplies the leaderboard label. The game stores the unique chosen alias and link confirmation under the account's hashed ID in Redis. The migration `scripts/migrate-polderhop-names.cjs` must seed existing accounts before exposing the new registration flow and can be repeated after deployment.

## De Luchtkraam

The game uses the verified Supabase player ID (or the existing passkey profile) to key the server-side collection in Redis. A guest wallet is linked to the browser cookie and moves to the account on the next authenticated game request. Buying an item equips it. IDs and prices are defined in `backend/polderhop/catalog.js`. Free flight milestones unlock automatically. The renderer and fitting room share the same pixel art. No currency is sold for real money.

The shop uses druppels (stored as coins). Only signed-in daily landings earn 10 drops plus one per full 100 points. Guest flights keep quiz scores, rankings, gifts and existing balances. Signing in does not create retroactive landing or day rewards. Practice never ranks or awards drops at landing. Only daily flights unlock milestone gifts and advance the pilot title.

The daily leaderboard closes at Amsterdam midnight. Redis checks the deadline when committing the final score. Keep the highest score without a player ID for up to 373 days, matching the lifetime of weekly rankings. The daily ranking and answer history expire after eight days. Signed-in winners receive 10 drops for each closed day and 50 for a closed week (Monday to Sunday). All tied leaders qualify. Account wallets settle pending days before starting the new week. Credits and unread notices use the same conditional wallet write. The browser acknowledges the displayed IDs separately, so a failed request cannot lose or duplicate a payout. The 31 December 2026 transition reserves any unspent provisional bonus for that day without undoing purchases or changing older results. Guest wallets expire after 365 days of inactivity. Account wallets have no TTL.

Run `node --test tests/polderhop*.test.cjs` to cover the game, accounts, guest transfer, purchases and bonuses.

### Public standings
The production document starts the status read in the head. With board=true, the response includes today's first page, reusing the daily report query after a landing. A failed board read on a new flight falls back to a separate read. On reload, session storage can paint up to three public names, scores, ranks and outfits for the same Amsterdam day (max 60 seconds). The server always refreshes this preview. A completed report can be reopened for ten seconds without another request. The dock displays only the top three. Opening the board reuses this response or the pending request. In-memory pages refresh after 10 seconds (60 for closed periods), keyed by Amsterdam day, period and offset. Stale rows stay visible during refresh. Account changes, a changed outfit or a completed daily flight invalidate the cache. The complete board uses pages of 20 and appends the viewer separately if needed. Equal scores share a place across page boundaries. Daily and weekly guest names stay scoped to the period. All players show their current pilot, balloon and basket. Account cards include the public flight pass with current-week scores, streaks, practice count, weekly wins, collection size and medal progress. The server sends only medal ID, progress and target. Balance, reward and claim details, purchased items, credentials and historical dates stay private. Guests have a period-specific card with their outfit and ranking.

The first all-time read seeds `polderhop:alltime` from existing account wallets in small SCAN batches. Each batch reads and indexes current values atomically, then a completion marker prevents repeat scans. Wallet writes set the absolute daily-only point total in the same Redis script as the landing or guest merge. Older mixed practice wallets join after conversion on their next visit. Passkey profile deletion removes the indexed member.

### Prestaties
The medal album is part of the authenticated Polderhop wallet. Signing in or registering transfers this browser’s pending daily scores and separate practice count once. Guest wallets retain a practice count and up to 365 days of daily counters. An existing account flight takes precedence for the same day. Legacy wallets can recover stored weekly guest scores and the last guest practice game still available today. Guest landings receive no retroactive flight drops. A day flight counts once per Amsterdam day. A nonzero practice finish increments only the separate practice count. Training ranks unlock at 5, 20, 50 and 100 scored practice flights. Each pays once. Mixed launch wallets are separated on first access, preserving all previously unlocked items, claimed medals and balances. Streaks use calendar dates. The wallet retains aggregate counters, the latest medal ID and claimed IDs, without saving extra answers. The server applies progress atomically with the landing. The collect action accepts one medal ID or all, checks eligibility, and credits the corresponding drops in the same conditional write as the claim. It never changes quiz scores or standings.

The album has 30 medals. Practice, legendary answers (1/5/25/100) and longest daily streak (3/7/14/30) use existing totals. Three challenges and four secrets evaluate individual daily flights at landing. Guest transfers carry only per-day bests and flags. No new answer history is retained or required. Public passes mask secret names and conditions even when earned. Pilot titles count only the 26 daily medals, retaining the original thresholds and adding titles at 20 and 26.
