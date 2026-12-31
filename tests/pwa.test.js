import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('../site/', import.meta.url));
const read = (path) => readFileSync(join(site, path), 'utf8');

const files = readdirSync(site, { recursive: true })
  .map((path) => path.split(sep).join('/'))
  .filter((path) => statSync(join(site, path)).isFile());

function precacheList() {
  const match = read('sw.js').match(/const PRECACHE = \[([\s\S]*?)\];/);
  assert.ok(match, 'PRECACHE array not found in sw.js');
  return [...match[1].matchAll(/'([^']*)'/g)].map((m) => m[1]);
}

test('every precache entry exists', () => {
  const missing = precacheList().filter((entry) =>
    !existsSync(join(site, entry === './' ? 'index.html' : entry)));
  assert.deepEqual(missing, []);
});

test('every site file is precached', () => {
  const listed = new Set(precacheList());
  const unlisted = files.filter((file) => file !== 'sw.js' && !listed.has(file));
  assert.deepEqual(unlisted, []);
  assert.ok(listed.has('./'));
});

test('manifest icons exist and have the declared sizes', () => {
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const purposes = new Set(manifest.icons.map((icon) => icon.purpose));
  assert.ok(purposes.has('any') && purposes.has('maskable'));
  for (const icon of manifest.icons) {
    assert.ok(existsSync(join(site, icon.src)), `${icon.src} is missing`);
    if (icon.type !== 'image/png') continue;
    const png = readFileSync(join(site, icon.src));
    assert.equal(png.toString('latin1', 1, 4), 'PNG', `${icon.src} is not a PNG`);
    // Width and height are in the IHDR chunk, which always comes first.
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes, icon.src);
  }
});

test('no file refers to an external URL', () => {
  const external = [];
  for (const file of files.filter((f) => /\.(html|css|js|webmanifest|svg)$/.test(f))) {
    for (const [url] of read(file).matchAll(/https?:\/\/[^\s"'`)<>]*/gi)) {
      if (!/^http:\/\/www\.w3\.org\//.test(url)) external.push(`${file}: ${url}`);
    }
  }
  assert.deepEqual(external, []);
});

test('every card back option has artwork in the stylesheet', async () => {
  const { PATTERNS, COLORS } = await import('../site/js/backs.js');
  const css = readFileSync(new URL('../site/style.css', import.meta.url), 'utf8');
  for (const pattern of PATTERNS) assert.ok(css.includes(`[data-pattern="${pattern}"]`), pattern);
  for (const color of COLORS) assert.ok(css.includes(`[data-color="${color}"]`), color);
});
