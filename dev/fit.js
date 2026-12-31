const { chromium } = require('./kit');
const path = require('path');
(async () => {
  const b = await chromium.launch({ channel: 'msedge' });
  const p = await b.newPage({ viewport: { width: 816, height: 1056 } });
  await p.goto('file:///' + path.join(__dirname, 'guide.html').replace(/\\/g, '/'));
  await p.emulateMedia({ media: 'print' });
  const rows = await p.evaluate(() => [...document.querySelectorAll('.page')].map((s, i) => {
    const top = s.getBoundingClientRect().top; const foot = s.querySelector('footer').getBoundingClientRect().top - top;
    const last = Math.max(...[...s.children].filter((e) => e.tagName !== 'FOOTER').map((e) => e.getBoundingClientRect().bottom - top));
    const wide = [...s.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > 816 - 60).map((e) => e.tagName + ':' + e.textContent.slice(0, 30));
    const missing = [...s.querySelectorAll('img')].filter((x) => !x.naturalWidth).map((x) => x.src);
    return `page ${i + 1}: content ends ${(last / 96).toFixed(2)}in, footer ${(foot / 96).toFixed(2)}in ${last < foot - 8 ? 'ok' : 'OVERLAP'}${wide.length ? ' WIDE ' + wide.join('|') : ''}${missing.length ? ' MISSING ' + missing : ''}`;
  }));
  console.log(rows.join('\n'));
  await b.close(); process.exit(0);
})();
