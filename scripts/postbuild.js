const { spawnSync } = require('node:child_process');

// The production Node server can serve these without compressing on each request.
const { readdirSync, readFileSync, writeFileSync } = require('node:fs');
const { brotliCompressSync } = require('node:zlib');
for (const name of readdirSync('build', { recursive: true })) {
  if (!name.endsWith('.svg')) continue;
  const file = 'build/' + name;
  writeFileSync(file + '.br', brotliCompressSync(readFileSync(file)));
}
for (const dir of ['build/static/js', 'build/static/css']) {
  for (const name of readdirSync(dir)) {
    if (!/\.(?:js|css)$/.test(name)) continue;
    const file = dir + '/' + name;
    writeFileSync(file + '.br', brotliCompressSync(readFileSync(file)));
  }
}

const game = spawnSync(process.execPath, ['scripts/build-polderhop.cjs'], { stdio: 'inherit' });
if (game.status !== 0) process.exit(game.status ?? 1);

if (!process.env.VERCEL && !process.env.CI) require('node:fs').rmSync('build/bundle-stats.json', { force: true });

if (process.env.VERCEL || process.env.CI) {
  console.log('Skipping react-snap during CI/Vercel build; writing route metadata fallbacks.');
  spawnSync(process.execPath, ['scripts/generate-og-images.js'], { stdio: 'inherit', env: process.env });
  const result = spawnSync(process.execPath, ['scripts/generate-static-route-meta.js'], {
    stdio: 'inherit',
    env: process.env
  });
  process.exit(result.status ?? 1);
}

const result = spawnSync('npx', ['react-snap'], {
  stdio: 'inherit',
  shell: true,
  env: process.env
});

process.exit(result.status ?? 1);
