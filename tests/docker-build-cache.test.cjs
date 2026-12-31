const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const dockerfile = fs.readFileSync(path.join(__dirname, '../Dockerfile'), 'utf8');
function stage(name) {
  const match = dockerfile.match(new RegExp('^FROM [^\\n]+ AS ' + name + '\\n([\\s\\S]*?)(?=^FROM |$(?![\\s\\S]))', 'm'));
  assert.ok(match, 'missing stage ' + name);
  return match[1];
}
const frontend = stage('frontend');
const verified = stage('verified');
const runtime = stage('runtime');
test('frontend inputs exclude only server-specific directories and keep root build configuration', () => {
  const copy = frontend.split('\n').find(line => line.startsWith('COPY '));
  assert.ok(copy);
  const excludes = [...copy.matchAll(/--exclude=([^ ]+)/g)].map(m=>m[1]).sort();
  assert.deepEqual(excludes, ['api','backend','deployment','tests']);
  assert.match(copy, / \. \.$/);
  assert.match(frontend, /CI=true npm run build && test -s build\/404\.html/);
  for (const dir of excludes) assert.ok(frontend.includes('test ! -e ' + dir));
  // Model the selected COPY inputs to demonstrate relevant invalidation.
  // Actual BuildKit cache behavior must still be checked in a staged build.
  const hash = files => crypto.createHash('sha256').update(JSON.stringify(Object.entries(files)
    .filter(([name])=>!excludes.includes(name.split('/')[0])).sort())).digest('hex');
  const originals = {'src/App.js':'a','public/polderhop/app.js':'b','scripts/postbuild.js':'c','package-lock.json':'d','backend/health.js':'e','tests/game.test.cjs':'f','api/index.js':'g','deployment/server.cjs':'h'};
  for (const name of Object.keys(originals)) {
    const changed = {...originals,[name]:'new'};
    assert.equal(hash(changed)===hash(originals), excludes.includes(name.split('/')[0]), name);
  }
});
test('runtime image is gated by full checkout and test suite, and retains build artifacts', () => {
  assert.match(verified, /^COPY \. \.$/m);
  assert.match(verified, /COPY --from=words \/app\/wordlee\.json \.\/backend\/wordlee\/wordlee\.json/);
  assert.match(verified, /COPY --from=frontend \/app\/build\/404\.html \/tmp\/portfolio-frontend-check\.html/);
  assert.match(verified, /RUN test -s \/tmp\/portfolio-frontend-check\.html && node --test scripts\/redis-fixture\.cjs tests\/\*\.test\.cjs/);
  assert.match(runtime, /COPY --from=verified --chown=node:node \/app\/backend \.\/backend/);
  assert.match(runtime, /COPY --from=frontend --chown=node:node \/app\/build \.\/build/);
  for (const pair of ['public/polderhop/matching.mjs ./public/polderhop/matching.mjs','api ./api','deployment/server.cjs ./deployment/server.cjs'])
    assert.ok(runtime.includes('COPY --chown=node:node ' + pair));
  assert.match(runtime, /^USER node$/m);
  assert.match(runtime, /HEALTHCHECK .*\/api\/health/);
});
