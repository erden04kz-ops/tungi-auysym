// Bundles everything into one self-contained page: dist/ for the local server, docs/ for GitHub Pages.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'es2022', write: false });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const page = readFileSync('src/index.html', 'utf8').replace('<!--BUNDLE-->', () => `<script>${js}</script>`);
for (const d of ['dist', 'docs']) { mkdirSync(d, { recursive: true }); writeFileSync(d + '/index.html', page); }
console.log('dist/index.html', (js.length / 1024 | 0) + ' KB');
