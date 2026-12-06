/** Renders public/og.png (1200x630) from the page's own fonts and colours. Run: npm run og (needs a Chromium: npm run setup:browsers). */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../e2e/harness.ts';

const web = join(dirname(fileURLToPath(import.meta.url)), '..');
const font = (f: string): string =>
  `data:font/woff2;base64,${readFileSync(join(web, 'public/fonts', f)).toString('base64')}`;

const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:S;src:url(${font('instrument-serif-latin-400-normal.woff2')})}
@font-face{font-family:M;font-weight:500;src:url(${font('ibm-plex-mono-latin-500-normal.woff2')})}
@font-face{font-family:M;font-weight:400;src:url(${font('ibm-plex-mono-latin-400-normal.woff2')})}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#0f0e0d;color:#f3eee4;position:relative;overflow:hidden}
.top{position:absolute;left:72px;right:72px;top:64px;display:flex;justify-content:space-between;font:500 22px M;letter-spacing:.12em;color:#cac3b5;padding-bottom:20px;border-bottom:1px solid #433f38}
.rule{position:absolute;left:72px;top:176px;width:7px;height:290px;background:#e5463a}
h1{position:absolute;left:112px;top:150px;font:400 168px/0.98 S;letter-spacing:-.012em;width:1000px}
.foot{position:absolute;left:72px;bottom:60px;font:400 21px M;color:#9a9386;letter-spacing:.02em}
</style><div class="top"><span>NOTHING ERRORED</span><span>A SQL MYSTERY</span></div><div class="rule"></div><h1>Every light<br>is green.</h1><div class="foot">The agent still did something it should not have. The logs are in the page.</div>`;

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
writeFileSync(join(web, 'public/og.png'), await page.screenshot({ type: 'png' }));
await browser.close();
console.log('wrote public/og.png');
