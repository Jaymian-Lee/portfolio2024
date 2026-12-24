# Scoped Redis export/import operator procedure

This script never writes the source. It uses the pinned official @redis/client RESP2 transport with Buffer mapping. The old Upstash native source must be rediss:// and the authorized existing credential must be available as REDIS_URL in the protected process environment (no argv, stdout, command echo, shell history, chat or Git). Target is the private dedicated Docker Redis TARGET_REDIS_URL, not the same endpoint, authorized password, DB 0, no published port. If native TLS or read-only password is unavailable, stop; no unverified REST/base64 substitute or access bypass.

Run the fixture first: node --test scripts/redis-migrate-fixture.cjs

Use a fresh dedicated operator directory chmod 0700 (backup file via exclusive create 0600; contains exact private content, keep encrypted/protected at rest). Source export command:
```sh
umask 077
node scripts/redis-migrate.cjs snapshot /protected/portfolio/initial.snapshot.json
```
Replace the illustrative path with the actual isolated Portfolio directory. Do not copy data to a chat or public folder. Successful output contains only counts and a content digest. Export double-scans both allowed namespaces; any differing value, key count or type, TTL drift, or empty snapshot fails. Other namespaces are never read. Required current inventory from verified source is 590 WordLee keys (261 sorted sets, 329 hashes), 4 stream keys (1 list, 3 strings), but reconcile any legitimate source changes before freeze; do not assume a differing inventory is okay. Limits 2000 keys, 64 MiB snapshot, 2 MiB per binary item, 10000 SCAN iterations; unexpected type stops.

Before final snapshot and import: coordinate source app/API/ingestion writers' actual freeze and no ongoing writes; preserve source backup, source stays unmodified. Keep target dedicated private, unpublished, no other writers or application connected. Take final new snapshot (exclusive filename). Only after proving real source fence and target isolation, inject SOURCE_WRITES_FENCED=YES and TARGET_PRIVATE_ISOLATED=YES in the protected environment and run:
```sh
node scripts/redis-migrate.cjs import /protected/portfolio/final.snapshot.json
node scripts/redis-migrate.cjs verify /protected/portfolio/final.snapshot.json
```
Import checks target DBSIZE=0, refuses nonempty, never deletes or overwrites pre-existing data, and preserves raw byte fields, sorted-set raw scores, list order and absolute expiration milliseconds (within 2s observational drift; near-expiry aborts before initial writes). Requires exact final source snapshot before and after import, target key count and byte parity. If any failure, quarantine partial private target; script never deletes, retries writes or makes traffic switch. Start new isolated empty target after investigation. Independently validate restart persistence, app smoke in a separate disposable fixture and source/target read counts before routing live; do not run source writes in tests.

Rollback only with write reconciliation; switching back after new target writes otherwise loses those changes. Keep original Upstash database and backup intact, no provider retirement or cost changes in this script.
