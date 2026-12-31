// Writes public/sw.js with the files to keep on each device and a fingerprint of each. The version changes when any file does.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, 'public');

// The page repeats the rules from _headers. When they change, the page does too, so no device keeps a new page with old rules.
const page = join(root, 'index.html');
const rules = readFileSync(join(root, '_headers'), 'utf8').match(/Content-Security-Policy: (.*?);? frame-ancestors/)[1];
writeFileSync(page, readFileSync(page, 'utf8').replace(/(http-equiv="Content-Security-Policy" content=")[^"]*/, (_, start) => start + rules));

// The ZIP code list isn't kept on devices: it's only needed while someone sets their town.
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && !['sw.js', '_headers', 'zips.txt'].includes(f.name))
  .map((f) => relative(root, join(f.parentPath, f.name)).replace(/\\/g, '/'))
  .sort();

const hash = createHash('sha256');
const list = {};
for (const f of files) {
  const bytes = readFileSync(join(root, f));
  hash.update(f).update(bytes);
  list[f === 'index.html' ? '/' : `/${f}`] = `sha256-${createHash('sha256').update(bytes).digest('base64')}`;
}
const template = readFileSync(join(import.meta.dirname, 'src', 'sw.js'), 'utf8');
hash.update(template);

writeFileSync(join(root, 'sw.js'), template.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(list)));