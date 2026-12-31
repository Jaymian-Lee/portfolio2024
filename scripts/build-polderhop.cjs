'use strict';
// Keep versioned assets available for verification. The game receives the same
// code and styles inline, while local development still uses source modules.
const { readFileSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { createHash } = require('node:crypto');
const { brotliCompressSync } = require('node:zlib');
const { writePage } = require('./initial-route.cjs');
const { rollup } = require('rollup');
const { minify } = require('terser');

const root = join(__dirname, '../build/polderhop');
function emit(ext, source) {
  const digest = createHash('sha256').update(source).digest('hex').slice(0, 16);
  const name = 'game-' + digest + '.' + ext;
  writeFileSync(join(root, name), source);
  writeFileSync(join(root, name + '.br'), brotliCompressSync(source));
  return name;
}
async function build() {
  const bundle = await rollup({
    input: join(root, 'app.js'),
    onwarn(warning) {
      throw Error(warning.message);
    },
  });
  const { output } = await bundle.generate({ format: 'es' });
  await bundle.close();
  if (output.length !== 1) throw Error('Expected one Polderhop entry');
  const js = emit('js', (await minify(output[0].code, { module: true })).code);
  const entry = join(root, 'index.html');
  let html = readFileSync(entry, 'utf8');
  const styles = [];
  html = html.replace(/<link rel="stylesheet" href="([\w.-]+\.css)"\s*\/>/g, (_, name) => {
    styles.push(readFileSync(join(root, name), 'utf8'));
    return '';
  });
  const script = '<script type="module" src="app.js"></script>';
  if (!styles.length || !html.includes(script)) throw Error('Missing game resources');
  // Pixel is used by every label. Inline the small font to avoid a second
  // round trip before the controls are readable on a first visit.
  const pixel = readFileSync(join(root, 'pixel.woff2')).toString('base64');
  const cssText = styles.join('\n').replace('url(pixel.woff2)', 'url(data:font/woff2;base64,' + pixel + ')');
  html = html.replace(/<link rel="preload" href="pixel\.woff2"[^>]+>/, '');
  const css = emit('css', cssText);
  const code = readFileSync(join(root, js), 'utf8');
  if (/<\/(script|style)\b/i.test(code + styles.join(''))) throw Error('Unsafe inline game asset');
  const sheet = '<style data-href="' + css + '">' + cssText + '</style>';
  const moduleTag = '<script type="module" data-src="' + js + '">' + code + '</script>';
  writePage(entry, html.replace(script, () => sheet + moduleTag));
}
build().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
