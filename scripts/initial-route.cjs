'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { brotliCompressSync, constants } = require('node:zlib');

const pages = {
  '/': 'App', '/word-lee': 'DailyWordPage', '/lab': 'LabPage', '/type-lee': 'TypeLeePage',
  '/toepen': 'ToepenPage', '/pesten': 'PestenPage', '/sp500-calculator': 'SP500CalculatorPage',
  '/stream': 'StreamDashboardPage', '/stream/chat': 'StreamChatPage'
};

// Keep the initial route in one compressed response. Webpack can still fetch
// the original, versioned chunks when navigating to any other page.
function initialRoute(build, groups) {
  const cache = new Map();
  const links = Object.entries({ ...pages, '/projects': 'ProjectCasePage' });
  const targets = Object.fromEntries(links.map(([route, name]) =>
    [route, groups[name].assets.map(asset => '/' + asset.name)]));
  const manifest = '<script id="route-assets" type="application/json">' + JSON.stringify(targets) + '</script>';
  function source(name) {
    if (!cache.has(name)) {
      const code = fs.readFileSync(path.join(build, name), 'utf8')
        .replace(/(?:\/\/#|\/\*#) sourceMappingURL=[^\n]+\s*$/, '');
      if (/<\/(?:style|script)\b/i.test(code)) throw Error('Unsafe inline asset: ' + name);
      cache.set(name, code);
    }
    return cache.get(name);
  }
  return (html, route) => {
    const key = route.replace(/^\/nl(?=\/|$)/, '') || '/';
    const page = key.startsWith('/projects/') ? 'ProjectCasePage' : pages[key];
    if (!page || !groups[page]) throw Error('Missing chunk group for ' + route);
    const styles = [], scripts = [];
    // Queue the split chunks before the runtime starts. MiniCssExtractPlugin
    // uses data-href to recognise a stylesheet already present in the page.
    for (const { name } of [...groups.main.assets, ...groups[page].assets]) {
      if (name.endsWith('.css')) styles.push('<style data-href="/' + name + '">' + source(name) + '</style>');
      if (name.endsWith('.js')) scripts.unshift('<script data-src="/' + name + '">' + source(name) + '</script>');
    }
    const main = /<script defer="defer" src="\/static\/js\/main\.[\w]+\.js"><\/script>/;
    const css = /<link href="\/static\/css\/main\.[\w]+\.css" rel="stylesheet">/;
    if (!main.test(html) || !css.test(html)) throw Error('Unexpected CRA entry markup');
    return html.replace(main, '').replace(css, () => styles.join(''))
      .replace('</body>', () => manifest + scripts.join('\n') + '</body>');
  };
}

function writePage(file, html) {
  fs.writeFileSync(file, html);
  fs.writeFileSync(file + '.br', brotliCompressSync(html, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 6 }
  }));
}

module.exports = { initialRoute, writePage };
