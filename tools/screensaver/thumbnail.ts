// Renders the macOS screensaver thumbnail from the real animation: `pnpm thumbnail:screensaver [seed] [t] [outDir]`.
// Needs `pnpm build:screensaver` first. macOS only (uses sips). Output: thumbnail.png (90x58) + thumbnail@2x.png (180x116).
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { chromium } from 'playwright';

/** The capture hooks main.ts exposes on window. */
type KgHooks = { kg: { pause(p: boolean): void; seek(t: number): void } };
const [seed = '1', t = '15.5', outDir = 'screensaver/mac'] = process.argv.slice(2);
const ROOT = 'dist-screensaver/web';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml' };

const server = createServer(async (req, res) => {
  const p = new URL(req.url ?? '/', 'http://x').pathname === '/' ? '/index.html' : new URL(req.url ?? '/', 'http://x').pathname;
  try {
    res.writeHead(200, { 'Content-Type': TYPES[extname(p)] ?? 'application/octet-stream' }).end(await readFile(join(ROOT, p)));
  } catch {
    res.writeHead(404).end();
  }
}).listen(0);
const port = (server.address() as { port: number }).port;

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 928 } }); // 90:58, rendered large and downscaled
await page.goto(`http://localhost:${port}/?seed=${seed}&density=1`);
await page.waitForSelector('canvas');
// The graph alone reads at 90 px: hide the chrome, lift brightness (the live scene is dark by design), add the logo.
await page.addStyleTag({ content: '.hud, .labels, .log, .progress, .comet, .blink { display: none !important; } canvas { filter: brightness(1.9) contrast(1.15) saturate(1.2); }' });
await page.evaluate(() => {
  const logo = document.createElement('img');
  logo.src = '/reshapex-logo.svg';
  logo.style.cssText = 'position:fixed;left:64px;top:56px;height:130px;filter:drop-shadow(0 0 8px #000)';
  document.body.append(logo);
});
await page.evaluate((time) => { const { kg } = window as unknown as KgHooks; kg.pause(false); kg.seek(Number(time) - 1); }, t);
await page.waitForTimeout(1500); // let trails and haze settle on the approach to t
await page.evaluate(() => (window as unknown as KgHooks).kg.pause(true));
const full = join(outDir, 'thumbnail-full.png');
await page.screenshot({ path: full });
await browser.close();
server.close();

const sips = (w: number, h: number, out: string): void => { execFileSync('sips', ['-z', String(h), String(w), full, '--out', out], { stdio: 'ignore' }); };
sips(180, 116, join(outDir, 'thumbnail@2x.png'));
sips(90, 58, join(outDir, 'thumbnail.png'));
execFileSync('rm', [full]);
console.log(`wrote ${outDir}/thumbnail.png and thumbnail@2x.png (seed ${seed}, t ${t})`);
