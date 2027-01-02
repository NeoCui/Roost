// Runs the tests against a private copy of the server. Usage: node run.js [tests]
// Without tests it runs all of them, which takes about 15 minutes. Every argument starts with an empty family, and tests joined by + share one.
// Set SHOW=1 to see everything the tests print.
const { spawn, spawnSync, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ALL = [
  't14.js', 't15.js', 't17.js', 't18.js', 't19.js', 't22.js', 't23.js', 't24.js',
  't1.js+t2.js+t3.js+t4.js+t5.js webkit+t8.js+t9.js+stress.js+t10.js+t11.js+zip-check.js+t12.js+t13.js+t16.js older/public ../public+t16.js older/public ../public /+t5.js edge',
  't6.js',
  't20.js', 't21.js',
];
const roost = path.join(__dirname, '..');
const state = path.join(__dirname, 'state');
const wrangler = path.join(roost, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const hello = () => fetch('http://127.0.0.1:8799/api/hello', { signal: AbortSignal.timeout(2000) }).then((r) => r.json()).catch((e) => {
  if (e.name === 'TypeError' || e.name === 'TimeoutError' || e.name === 'AbortError') return null;
  throw e;
});
const stop = (child) => child && spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F']);
let passed = 0;
let failed = 0;

/** The update tests need an older version with different scripts and page rules. */
function makeOlder() {
  const dir = path.join(__dirname, 'older');
  fs.rmSync(dir, { recursive: true, force: true });
  for (const f of ['build.mjs', 'src', 'public']) fs.cpSync(path.join(roost, f), path.join(dir, f), { recursive: true });
  for (const [file, start] of [['settings.js', 'export function Settings({ open }) {'], ['store.js', 'export async function findPlaces(text) {']]) {
    const script = path.join(dir, 'public', file);
    const code = fs.readFileSync(script, 'utf8');
    if (!code.includes(start)) throw new Error(`${file} has changed. Update makeOlder in run.js.`);
    fs.writeFileSync(script, code.replace(start, () => `${start}\n  // an older version`));
  }
  const headers = path.join(dir, 'public', '_headers');
  fs.writeFileSync(headers, fs.readFileSync(headers, 'utf8').replace('frame-ancestors', "object-src 'none'; frame-ancestors"));
  execFileSync(process.execPath, ['build.mjs'], { cwd: dir, stdio: 'inherit' });
}

function run(test) {
  const started = Date.now();
  const result = spawnSync(process.execPath, test.trim().split(' '), { cwd: __dirname, encoding: 'utf8', timeout: 400000 });
  const lines = `${result.stdout}${result.stderr}`.split('\n').filter((l) => !/style-src/.test(l));
  const oks = lines.filter((l) => /^\s+ok /.test(l)).length;
  passed += oks;
  if (result.status !== 0) failed++;
  console.log(`${test.padEnd(26)} ${result.status === 0 ? 'passed' : 'FAILED'}  ${String(oks).padStart(2)} checks  ${Math.round((Date.now() - started) / 1000)} s`);
  if (process.env.SHOW) console.log(lines.join('\n'));
  else if (result.status !== 0) console.log(lines.slice(-16).join('\n'));
}

(async () => {
  if (!fs.existsSync(wrangler)) throw new Error('Run npm ci in the main folder first.');
  if (await hello()) throw new Error('Something already answers on port 8799.');
  execFileSync(process.execPath, ['build.mjs'], { cwd: roost, stdio: 'inherit' });
  makeOlder();
  for (const group of process.argv.length > 2 ? process.argv.slice(2) : ALL) {
    // These restart their own servers.
    if (group === 't20.js' || group === 't21.js') {
      run(group);
      continue;
    }
    // Windows needs a moment before it lets go of the last server's files.
    for (let i = 0; i < 20 && fs.existsSync(state); i++) {
      try {
        fs.rmSync(state, { recursive: true, force: true });
      } catch {
        await wait(500);
      }
    }
    for (const f of ['wall.json', 'desk.json', 'code.txt']) fs.rmSync(path.join(__dirname, f), { force: true });
    const server = spawn(process.execPath, [wrangler, 'dev', '--port', '8799', '--ip', '127.0.0.1', '--var', 'ALLOW_HTTP_FEEDS:1', '--persist-to', state], { cwd: roost, stdio: 'ignore', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: 'true' } });
    const feeds = /t3|t9/.test(group) ? spawn(process.execPath, ['feeds.js'], { cwd: __dirname, stdio: 'ignore' }) : null;
    try {
      let answer = null;
      for (let i = 0; i < 90 && !answer; i++) {
        await wait(500);
        answer = await hello();
      }
      if (!answer || answer.started) throw new Error('The test server didn\u2019t start with an empty family.');
      for (const test of group.split('+')) run(test);
    } finally {
      stop(server);
      stop(feeds);
    }
    for (let i = 0; i < 40 && (await hello()); i++) await wait(250);
  }
  console.log(`total ${passed} checks passed, ${failed} runs failed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
