// Açılış görsellerini üretir. Çalıştır: node tools/splash-assets.mjs
//  • src/splash/wordmark.png  — "Anımsa" yazısı (Inter SemiBold, saydam zemin, 3x). Sayfadaki açılışta da aynı resim kullanılır.
//  • src/splash/wordmark.json — yazının CSS boyutu
//  • src/splash/launch-<WxH>.png — iOS'un uygulama yüklenirken gösterdiği sabit görsel: koyu zemin + ortada yazı.
//    Sayfadaki açılışın ilk karesiyle piksel piksel aynı yerleşim (aynı tarayıcı yerleşimiyle çizilir).
// Yazı tipi yalnızca burada, çizim için kullanılır; uygulamaya eklenmez (tools/fonts/OFL-Inter.txt).
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const { chromium } = createRequire(import.meta.url)('playwright');

const root = new URL('../', import.meta.url);
const out = new URL('src/splash/', root);
mkdirSync(out, { recursive: true });
const font = f => readFileSync(new URL('tools/fonts/' + f, root)).toString('base64');
// İki ayrı aile: Türkçe "ı" (U+0131) latin dosyasında, "ğ ş İ" gibi harfler latin-ext dosyasında
const FACES = `
@font-face { font-family: InterL; font-weight: 600; src: url(data:font/woff2;base64,${font('inter-latin-600-normal.woff2')}) format('woff2'); }
@font-face { font-family: InterX; font-weight: 600; src: url(data:font/woff2;base64,${font('inter-latin-ext-600-normal.woff2')}) format('woff2'); }`;

// [css genişlik, css yükseklik, piksel oranı] — 12 iPhone boyutu
export const DEVICES = [[440, 956, 3], [402, 874, 3], [430, 932, 3], [393, 852, 3], [428, 926, 3], [390, 844, 3], [375, 812, 3], [360, 780, 3], [414, 896, 3], [414, 896, 2], [414, 736, 3], [375, 667, 2], [420, 912, 3], [375, 812, 2], [320, 568, 2]];

const browser = await chromium.launch();

// 1) Yazı resmi
const p = await browser.newPage({ viewport: { width: 600, height: 300 }, deviceScaleFactor: 3 });
await p.setContent(`<!doctype html><html><head><style>${FACES}
  html, body { margin: 0; background: transparent; }
  #w { display: inline-block; padding: 6px 4px; font: 600 46px/1 InterL, InterX; letter-spacing: 0.02em; color: #F5F7FF; white-space: nowrap; }
</style></head><body><div id="w">Anımsa</div></body></html>`);
await p.evaluate(() => document.fonts.ready);
// Her harfin gerçekten Inter ile çizildiğini doğrula (yedek yazı tipine düşen harf genişliği farklı çıkar)
const ok = await p.evaluate(async () => { await document.fonts.load('600 46px InterL', 'Anımsa'); return document.fonts.check('600 46px InterL', 'Anımsa'); });
if (!ok) throw new Error('Inter yüklenemedi');
const cmp = await p.evaluate(() => { const m = (f) => { const c = document.createElement('canvas').getContext('2d'); c.font = '600 46px ' + f; return c.measureText('ı').width; }; return { inter: m('InterL'), serif: m('serif') }; });
if (Math.abs(cmp.inter - cmp.serif) < 0.5) throw new Error('"ı" harfi Inter ile çizilmiyor: ' + JSON.stringify(cmp));
// CSS boyutunu tam sayıya sabitle: sayfada ve açılış görselinde aynı kutu
const box = await p.evaluate(() => { const r = document.getElementById('w').getBoundingClientRect(); return { w: Math.ceil(r.width), h: Math.ceil(r.height) }; });
await p.evaluate(b => { const el = document.getElementById('w'); el.style.width = b.w + 'px'; el.style.height = b.h + 'px'; el.style.boxSizing = 'border-box'; el.style.textAlign = 'center'; }, box);
const png = await p.locator('#w').screenshot({ omitBackground: true });
writeFileSync(new URL('wordmark.png', out), png);
writeFileSync(new URL('wordmark.json', out), JSON.stringify(box));
console.log('yazı', box, png.length + ' B');
const dataUri = 'data:image/png;base64,' + png.toString('base64');

// 2) iOS açılış görselleri: sayfadaki açılışın ilk karesiyle aynı yerleşim
const quant = (file) => {
  const r = spawnSync('python3', ['-I', '-c', `
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
im.quantize(colors=24, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(sys.argv[1], optimize=True)
`, file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('PNG küçültülemedi: ' + r.stderr);
};
for (const [w, h, d] of DEVICES) {
  const pg = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: d });
  await pg.setContent(`<!doctype html><html><head><style>
    html, body { margin: 0; height: 100%; background: #05060F; }
    .s { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; }
    img { display: block; width: ${box.w}px; height: ${box.h}px; }
  </style></head><body><div class="s"><img src="${dataUri}"></div></body></html>`);
  await pg.waitForFunction(() => document.querySelector('img').complete);
  const file = new URL(`launch-${w * d}x${h * d}.png`, out).pathname;
  await pg.screenshot({ path: file });
  quant(file);
  console.log('açılış', `${w * d}x${h * d}`, readFileSync(file).length + ' B');
  await pg.close();
}
await browser.close();
