// Puts Roost on your own free Cloudflare account. Run it again at any time to update; your family's data stays.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const here = import.meta.dirname;
const say = (text) => console.log(text);
const stop = (text) => {
  say(`\n${text}`);
  process.exit(1);
};

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 19)) stop(`Your Node.js (${process.versions.node}) is too old. Install the current version from https://nodejs.org, then try again.`);

// npm writes this file last, so a download that was cut short starts again.
if (!existsSync(join(here, 'node_modules', '.package-lock.json'))) {
  say('Step 1 of 3: getting the upload tool. This takes about a minute.\n');
  const npm = spawnSync('npm ci --ignore-scripts --no-audit --no-fund --loglevel=error', { cwd: here, stdio: 'inherit', shell: true });
  if (npm.status !== 0) stop('The upload tool couldn\u2019t be downloaded. Check your internet connection, then double-click install.cmd again.');
} else say('Step 1 of 3: the upload tool is ready.');

say('\nStep 2 of 3: putting Roost online. If your browser opens, sign in to Cloudflare and choose Allow or Authorize.\n');
const report = join(tmpdir(), `roost-${process.pid}.json`);
const deploy = spawnSync(process.execPath, [join(here, 'node_modules', 'wrangler', 'bin', 'wrangler.js'), 'deploy'], {
  cwd: here,
  stdio: 'inherit',
  env: { ...process.env, WRANGLER_OUTPUT_FILE_PATH: report, WRANGLER_SEND_METRICS: 'false', WRANGLER_NO_SKILLS_UPDATE_PROMPTS: 'true', WRANGLER_HIDE_BANNER: 'true' },
});
const lines = existsSync(report) ? readFileSync(report, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : [];
rmSync(report, { force: true });
if (deploy.status !== 0) stop('Roost isn\u2019t online yet. Read the message above, fix that, then double-click install.cmd again.\nIf it mentions your email address, open the email from Cloudflare and confirm it first.');

const target = lines.findLast((l) => l.type === 'deploy')?.targets?.find((t) => t.includes('.workers.dev'));
if (!target) stop('Roost was uploaded, but it has no web address. In the Cloudflare dashboard, open Workers & Pages, roost, Settings, Domains & Routes, and turn on workers.dev.');
const address = new URL(target.startsWith('http') ? target : `https://${target}`).origin;
writeFileSync(join(here, 'my-roost-address.txt'), `${address}\n`);

say('\nStep 3 of 3: waiting for the address to start working. A new one can take a few minutes.');
let ready = false;
for (let i = 0; i < 90 && !ready; i++) {
  ready = await fetch(`${address}/api/hello`, { signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);
  if (!ready) await new Promise((r) => setTimeout(r, 4000));
}

say(`\nYour Roost: ${address}`);
if (!ready) stop('It isn\u2019t answering yet. Wait ten minutes, then open the address above.');
say('It\u2019s online. Continue in the browser window that opens now.');
if (process.platform === 'win32') spawnSync('cmd', ['/c', 'start', '', address]);
else spawnSync(process.platform === 'darwin' ? 'open' : 'xdg-open', [address]);
