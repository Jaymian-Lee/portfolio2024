'use strict';
// Fingerprint only the generated assets. The HTML always revalidates so an
// update changes both URLs together. Source modules still run on the dev server.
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
  const css = emit('css', styles.join('\n'));
  const code = readFileSync(join(root, js), 'utf8');
  if (/<\/(script|style)\b/i.test(code + styles.join(''))) throw Error('Unsafe inline game asset');
  const sheet = '<style data-href="' + css + '">' + styles.join('\n') + '</style>';
  const moduleTag = '<script type="module" data-src="' + js + '">' + code + '</script>';
  writePage(entry, html.replace(script, () => sheet + moduleTag));
}
build().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
