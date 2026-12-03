// Tüm kaynakları tek dosya worker.js içine paketler. Çalıştır: node tools/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const VERSION = '1.0.0';
const r = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const b64 = p => readFileSync(new URL('../' + p, import.meta.url)).toString('base64');

// ES modül sözdizimini düz betiğe çevir
const stripModule = src => src
  .replace(/^import [^\n]*;\n/gm, '')
  .replace(/^export (async function|function|const|let|class) /gm, '$1 ');

// 1) İstemci betiği: ayrıştırıcı + uygulama
// Derleme kodu: kaynakların özeti. Ayarlarda görünür; telefonda hangi sürümün çalıştığı buradan anlaşılır.
const BUILD = createHash('sha256').update(['src/parser.js', 'src/push.js', 'src/server.js', 'src/client/app.js', 'src/client/app.css', 'src/client/index.html', 'src/client/sw.js', 'src/splash/wordmark.json', 'tools/build.mjs'].map(r).join('\n')).digest('hex').slice(0, 7);
const clientJs = stripModule(r('src/parser.js')) + '\n' + r('src/client/app.js').replace('__VERSION__', `${VERSION} · ${BUILD}`);
if (/<\/script/i.test(clientJs)) throw new Error('İstemci JS içinde </script geçiyor');
const css = r('src/client/app.css');

// iOS açılış görselleri ve sayfadaki açılışın yazısı: tools/splash-assets.mjs ile üretilir (src/splash/)
const WM = JSON.parse(r('src/splash/wordmark.json'));
const WORDMARK = 'data:image/png;base64,' + b64('src/splash/wordmark.png');
const DEVICES = [[440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3], [375, 812, 3], [360, 780, 3], [414, 896, 3], [414, 896, 2], [414, 736, 3], [375, 667, 2], [420, 912, 3], [375, 812, 2], [320, 568, 2]];
const SPLASH = {};
const SRC_HASH = createHash('sha256').update(r('src/splash/wordmark.json')).update(b64('src/splash/wordmark.png')).digest('hex').slice(0, 8);
const splashLinks = DEVICES.map(([w, h, d]) => {
  const size = `${w * d}x${h * d}`;
  SPLASH[size] = b64(`src/splash/launch-${size}.png`);
  return `<link rel="apple-touch-startup-image" media="(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${d}) and (orientation: portrait)" href="/splash-${size}.png?v=${SRC_HASH}">`;
}).join('\n');
const page = r('src/client/index.html')
  .replace('<!--__SPLASH_LINKS__-->', () => splashLinks)
  .replace('__WM_W__', String(WM.w)).replace('__WM_H__', String(WM.h)).replace('__WORDMARK__', () => WORDMARK)
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => clientJs);

// 2) Service worker: içerik özetinden önbellek sürümü
const hash = createHash('sha256').update(page).update(r('src/client/sw.js')).update(VERSION).digest('hex').slice(0, 10);
const sw = r('src/client/sw.js').replace('__HASH__', hash);

// 3) Manifest
const manifest = JSON.stringify({
  name: 'Anımsa', short_name: 'Anımsa', description: 'Söyle, unutma. Sesli ve yazılı hatırlatıcı.',
  lang: 'tr', dir: 'ltr', start_url: '/', scope: '/', id: '/', display: 'standalone', orientation: 'portrait',
  theme_color: '#05060F', background_color: '#05060F',
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: '/icon-180.png', sizes: '180x180', type: 'image/png' }
  ]
}, null, 2);

const ASSETS = { html: page, sw, manifest, icon180: b64('src/icons/icon-180.png'), icon192: b64('src/icons/icon-192.png'), icon512: b64('src/icons/icon-512.png'), splash: SPLASH };

// 4) Sunucu kodu
const server = stripModule(r('src/parser.js')) + '\n' + stripModule(r('src/push.js')) + '\n' + stripModule(r('src/server.js'));

const out = `/* ════════════════════════════════════════════════════════════════
   ANIMSA — Sesli & yazılı hatırlatıcı (iPhone PWA)  ·  sürüm ${VERSION} · derleme ${BUILD}
   Tek dosya Cloudflare Worker (module biçimi). Bu dosyayı Cloudflare
   panelindeki düzenleyiciye olduğu gibi yapıştırın.
   Gerekenler: "KV" adlı KV bağlaması + her dakika cron (* * * * *).
   Ayrıntılar: KURULUM.md
   Bu dosya tools/build.mjs ile src/ klasöründen üretilir; elle düzenlemeyin.
   ════════════════════════════════════════════════════════════════ */

${server}

/* ── Gömülü uygulama dosyaları (HTML, service worker, manifest, ikonlar) ── */
const ASSETS = ${JSON.stringify(ASSETS)};

export default makeWorker(ASSETS);
`;
writeFileSync(new URL('../worker.js', import.meta.url), out);
console.log(`derleme ${BUILD} · worker.js yazıldı: ${(out.length / 1024).toFixed(0)} KB (HTML ${(page.length / 1024).toFixed(0)} KB), önbellek ${hash}`);
