import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';

const root=new URL('../',import.meta.url);
const [destination,mode]=process.argv.slice(2);
if(!destination||!['macos','windows'].includes(mode))throw Error('Usage: bundle-web.mjs <index.html> <macos|windows>');
const isWindows=mode==='windows';
const moduleOrder = [
  'federal-calendar', 'timeline-nav', 'competence-labels', 'teams', 'workspace',
  'model', 'excel-snapshot', 'excel-zip', 'excel-export', 'motion', 'project-actions', 'updates', 'app',
];
const modules = [];
const imports = /^import\s*\{[^}]*\}\s*from '\.\/([a-z-]+)\.js';\n/gm;
for (const name of moduleOrder) {
  const source = await readFile(new URL(`src/${name}.js`, root), 'utf8');
  for (const [, dependency] of source.matchAll(imports)) {
    if (!moduleOrder.slice(0, modules.length).includes(dependency)) {
      throw new Error(`Load ${dependency} before ${name}`);
    }
  }
  const bundled = source.replace(imports, '').replace(/^export (?=(?:const|function|async function)\b)/gm, '');
  if (/^(import|export)\s/m.test(bundled)) throw new Error(`Unsupported module syntax in ${name}`);
  modules.push(bundled);
}
const script = `(() => {
'use strict';
window.rmxShell?.onEvent((type, detail) => {
  if (type === 'rmx-windows-backdrop') {
    document.documentElement.classList.toggle('windows-acrylic', detail === true);
    return;
  }
  window.dispatchEvent(new CustomEvent(type, { detail }));
});
${modules.join('\n')}
})();`;
const css = await readFile(new URL('src/style.css', root), 'utf8');
if (/<\/script/i.test(script) || /<\/style/i.test(css)) throw new Error('Invalid inline bundle');
const scriptHash = createHash('sha256').update(script).digest('base64');
const windowsCSS = isWindows ? await readFile(new URL('windows/backdrop.css',root),'utf8') : '';
const html=`<!doctype html>
<html lang="ru"${isWindows?' class="rmx-windows"':''}><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${scriptHash}'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
<title>RM X</title><style>${css}
${windowsCSS}</style></head>
<body><div id="app"></div><div id="notice" role="status" aria-live="polite"></div><dialog id="editor"></dialog><script>${script}</script></body></html>\n`;
await writeFile(destination, html);

