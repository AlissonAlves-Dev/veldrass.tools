import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const BASE = 'https://veldrass-tools.vercel.app';
const ALT = 'Veldrass Tools: Boss Watch, Calculadora de farm, Comparar pets, Evoluir a forja e Dicas de pontos';
const publicDir = new URL('./public/', import.meta.url);
const read = (file) => readFileSync(new URL(file, publicDir), 'utf8');

// Toda página nova em public/ entra na conferência sozinha.
const pages = readdirSync(publicDir, { recursive: true })
  .map((file) => file.replaceAll('\\', '/'))
  .filter((file) => file === 'index.html' || file.endsWith('/index.html'))
  .map((file) => ({ file, url: `${BASE}/${file.slice(0, -'index.html'.length)}` }));

// Valor de uma tag do <head>, que tem de aparecer exatamente uma vez.
function tag(head, pattern, name) {
  const found = [...head.matchAll(new RegExp(pattern, 'g'))];
  assert.equal(found.length, 1, `${name}: esperava 1 tag, achei ${found.length}`);
  return found[0][1];
}
const meta = (head, attribute, key) => tag(head, `<meta ${attribute}="${key}" content="([^"]*)"`, key);

test('SEO: as 6 páginas públicas são conferidas', () => {
  assert.equal(pages.length, 6);
});

for (const { file, url } of pages) {
  test(`SEO: ${file} tem canonical, Open Graph e Twitter Card coerentes`, () => {
    const head = read(file).split('</head>')[0];
    const title = tag(head, '<title>([^<]*)</title>', 'title');
    const description = meta(head, 'name', 'description');

    assert.equal(tag(head, '<link rel="canonical" href="([^"]*)"', 'canonical'), url);
    const expected = {
      property: {
        'og:type': 'website', 'og:locale': 'pt_BR', 'og:site_name': 'Veldrass Tools', 'og:url': url,
        'og:title': title, 'og:description': description, 'og:image': `${BASE}/og.png`,
        'og:image:type': 'image/png', 'og:image:width': '1200', 'og:image:height': '630', 'og:image:alt': ALT
      },
      name: {
        'twitter:card': 'summary_large_image', 'twitter:title': title, 'twitter:description': description,
        'twitter:image': `${BASE}/og.png`, 'twitter:image:alt': ALT
      }
    };
    for (const [attribute, tags] of Object.entries(expected)) {
      for (const [key, value] of Object.entries(tags)) assert.equal(meta(head, attribute, key), value, key);
    }
  });
}

test('SEO: og.png é um PNG de 1200x630 com menos de 300 KB', () => {
  const png = readFileSync(new URL('og.png', publicDir));
  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.ok(png.length < 300 * 1024, `og.png com ${png.length} bytes`);
});

test('SEO: o sitemap lista exatamente as URLs canônicas', () => {
  const sitemap = read('sitemap.xml');
  assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(sitemap, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const listed = [...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);
  assert.deepEqual(listed.sort(), pages.map((page) => page.url).sort());
});

test('SEO: robots.txt libera o site, bloqueia /api/ e aponta o sitemap', () => {
  const lines = read('robots.txt').split(/\r?\n/).filter(Boolean);
  assert.deepEqual(lines, ['User-agent: *', 'Disallow: /api/', `Sitemap: ${BASE}/sitemap.xml`]);
});
