// Where the pieces of the built page go. The game is the same in both layouts:
//
//   npm run build      dist/mohas-roham.html   ONE file with everything inside, opens from disk too
//   npm run build:web  dist-web/               for web servers (GitHub Pages, mp-server): a small page that shows the
//                                              loading screen at once; the code, the models, the pictures and the sounds
//                                              are files of their own with a hash in the name, so a browser keeps them,
//                                              and after an update downloads only what has changed
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const PAGE = 'mohas-roham.html';

export function pageLayout({ web }) {
  return {
    name: 'page-layout',
    apply: 'build',
    enforce: 'post',
    generateBundle: { order: 'post', handler(_options, bundle) { bundle[PAGE].source = (web ? webPage : singlePage)(bundle[PAGE].source, bundle); } },
  };
}

// The code is 97 % of the file. At the end of the body it leaves the loading screen free to appear while the file is still coming.
export function singlePage(html) {
  const script = /<script type="module"[^>]*>[\s\S]*?<\/script>\s*/.exec(html)[0], rest = html.replace(script, () => '');
  const end = rest.lastIndexOf('</body>');
  return rest.slice(0, end) + script.trimEnd() + '\n' + rest.slice(end);
}

// Models and pictures are requested together with the code, not after it has started. (The sounds wait for the menu: AUD.prefetch.)
export function webPage(html, bundle) {
  const size = {}, links = [];
  for (const [file, item] of Object.entries(bundle)) {
    const type = path.extname(file);
    if (type === '.js') size[path.basename(file)] = gzipSync(item.code).length;
    if (type !== '.glb' && type !== '.webp') continue;
    size[path.basename(file)] = item.source.length;
    links.push(`<link rel="preload" as="${type === '.glb' ? 'fetch' : 'image'}" crossorigin href="./${file}">`);
  }
  return html.replace('<meta charset="UTF-8">', m => `${m}\n<script>(${loadProgress})(${JSON.stringify(size)});</script>`)
    .replace('</head>', m => `${links.join('\n')}\n${m}`);
}

// Runs in the page, before anything else is there. The first half of the loading bar is the download (by the size of the files
// that have arrived), the second half belongs to the game (src/game/27-frame-warmup.js).
function loadProgress(size) {
  var all = 0, got = 0, failed = false, name;
  for (name in size) all += size[name];
  addEventListener('error', function (e) { if (e.target && e.target.tagName === 'SCRIPT') failed = true; }, true);
  var timer = setInterval(function () {
    var screen = document.getElementById('loading'), bar = document.getElementById('loadbar'); if (!bar) return;
    performance.getEntriesByType('resource').forEach(function (e) { var n = e.name.split('/').pop(); got += size[n] || 0; size[n] = 0; });
    if (got / all * 50 > (parseFloat(bar.style.width) || 0)) bar.style.width = got / all * 50 + '%';
    if (failed) {
      screen.className = 'fail';
      screen.querySelector('.lsub').textContent = 'A játékot nem sikerült letölteni. Töltsd újra az oldalt! · The download failed. Please reload the page.';
    }
    if (failed || got >= all || screen.className) clearInterval(timer);
  }, 100);
}
