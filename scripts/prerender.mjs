// Writes the rules pages as plain HTML beside the app, after `vite build`
// and `vite build --ssr src/prerender.tsx`. Each page is dist/index.html with
// the rendered rules inside #root and its own title, description, canonical
// and link-preview tags; nginx serves /rules/belot from dist/rules/belot.html
// and the app takes over once it has loaded.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const ssrDir = join(root, 'dist-ssr');
const SITE = 'https://deck.bg';

const { renderRulesPages } = await import(pathToFileURL(join(ssrDir, 'prerender.js')).href);
const shell = readFileSync(join(dist, 'index.html'), 'utf8');

const escape = (text) =>
    text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A search result shows about 155 characters; cut at a word, not inside one. */
const short = (text, max = 155) => {
    const flat = text.replace(/\s+/g, ' ').trim();
    if (flat.length <= max) return flat;
    return `${flat.slice(0, flat.lastIndexOf(' ', max - 1))}…`;
};

/** Replaces exactly one match, or fails the build: a silent miss would ship the home page's tags. */
const replaceOnce = (html, pattern, value, what) => {
    const matches = html.match(new RegExp(pattern.source, 'g')) ?? [];
    if (matches.length !== 1) throw new Error(`prerender: expected one ${what} in index.html, found ${matches.length}`);
    return html.replace(pattern, value);
};

for (const page of renderRulesPages()) {
    const url = `${SITE}${page.path}`;
    const title = escape(page.title);
    const description = escape(short(page.description));

    let html = shell;
    html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`, '<title>');
    html = replaceOnce(html, /<meta name="description" content="[^"]*" \/>/,
        `<meta name="description" content="${description}" />\n  <link rel="canonical" href="${url}" />`, 'description');
    html = replaceOnce(html, /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${url}" />`, 'og:url');
    html = replaceOnce(html, /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${title}" />`, 'og:title');
    html = replaceOnce(html, /<meta property="og:description" content="[^"]*" \/>/,
        `<meta property="og:description" content="${description}" />`, 'og:description');
    html = replaceOnce(html, /<div id="root"><\/div>/, `<div id="root">${page.html}</div>`, '#root');

    const file = join(dist, `${page.path.slice(1)}.html`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
    console.log(`prerender: ${page.path} -> ${file.slice(root.length + 1)}`);
}

rmSync(ssrDir, { recursive: true, force: true });
