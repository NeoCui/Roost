const { webkit, chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const URL_ = 'http://127.0.0.1:8799';
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Safari/605.1.15';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1';

const devices = {
  wall: { viewport: { width: 1024, height: 768 }, screen: { width: 1024, height: 768 }, deviceScaleFactor: 2, hasTouch: true, userAgent: IPAD },
  upright: { viewport: { width: 768, height: 1024 }, screen: { width: 768, height: 1024 }, deviceScaleFactor: 2, hasTouch: true, userAgent: IPAD },
  phone: { viewport: { width: 390, height: 780 }, screen: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IPHONE },
  desk: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
};

const problems = [];
async function device(browser, kind, { home = true, zone = 'America/Los_Angeles', storageState } = {}) {
  const context = await browser.newContext({ ...devices[kind], locale: 'en-US', timezoneId: zone, storageState });
  if (kind !== 'desk') {
    await context.addInitScript((standalone) => {
      Object.defineProperty(navigator, 'standalone', { get: () => standalone });
      Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 });
    }, home);
  }
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${kind}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${kind} PAGE ERROR: ${e.message}\n${e.stack}`));
  return page;
}
// Fakes outside services inside the page, because Playwright can't see requests once the service worker runs.
// answers: [[pattern, body], ...]. The first match wins.
const outside = (page, answers) => page.context().addInitScript((answers) => {
  const real = window.fetch; window.__outside = [];
  window.fetch = (url, options) => { const hit = answers.find(([a]) => new RegExp(a).test(String(url))); if (!hit) return real.call(window, url, options); window.__outside.push(String(url)); return Promise.resolve(new Response(JSON.stringify(hit[1]), { status: 200, headers: { 'content-type': 'application/json' } })); };
}, answers);
// Opening a page in the half second in which an update restarts it can hang. Opening it once more always works.
const visit = (page, url) => page.goto(url, { timeout: 10000 }).catch(() => page.goto(url));
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
module.exports = { devices, outside, webkit, chromium, URL_, device, shot, problems, visit, SHOTS };
