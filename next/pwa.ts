import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Plugin } from 'vite';

/**
 * The installable part of Cheskys 2.0: adds its manifest, icons and service worker to the build,
 * and gives the worker the list of files this version needs. Used only when 2.0 is built.
 */
export function nextPwa(): Plugin {
  const read = (file: string) => fs.readFileSync(path.join(__dirname, file));
  const icons = fs.readdirSync(path.join(__dirname, 'icons')).map(f => `icons/${f}`);
  return {
    name: 'cheskys-next-pwa',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: (_html, ctx) => (ctx.filename.replace(/\\/g, '/').endsWith('/next/index.html') ? [
      { tag: 'link', attrs: { rel: 'manifest', href: '/next/manifest.webmanifest' }, injectTo: 'head' },
      { tag: 'link', attrs: { rel: 'icon', type: 'image/png', href: '/next/icons/icon-192.png' }, injectTo: 'head' },
      { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/next/icons/apple-180.png' }, injectTo: 'head' },
    ] : []),
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const files = new Set<string>();
        const add = (name: string) => {
          const item = bundle[name];
          if (!item || files.has(name)) return;
          files.add(name);
          if (item.type === 'chunk') {
            // The 3D board is large and optional: fetched when it is first shown, not with the app.
            const later = item.dynamicImports.filter(f => { const c = bundle[f]; return !(c?.type === 'chunk' && c.facadeModuleId?.replace(/\\/g, '/').endsWith('/next/arena/Arena.tsx')); });
            [...item.imports, ...later, ...(item.viteMetadata?.importedCss ?? []), ...(item.viteMetadata?.importedAssets ?? [])].forEach(add);
          }
          // Files named inside the code or the styles: the engine's worker, fonts.
          const text = item.type === 'chunk' ? item.code : name.endsWith('.css') ? String(item.source) : '';
          if (text) for (const other of Object.keys(bundle)) if (bundle[other].type === 'asset' && /\.(js|woff2)$/.test(other) && text.includes(path.basename(other))) add(other);
        };
        const entry = Object.values(bundle).find(b => b.type === 'chunk' && b.isEntry && b.facadeModuleId?.replace(/\\/g, '/').endsWith('/next/index.html'));
        const page = bundle['next/index.html'];
        if (!entry || page?.type !== 'asset') this.error('The Cheskys 2.0 page was not found in the build.');
        add(entry.fileName);

        const statics = ['manifest.webmanifest', ...icons];
        const list = ['next/index.html', ...files, 'next/icons/icon-192.png'].map(f => `/${f}`).sort();
        // File names carry their content, so the list and the page together name the version.
        const version = createHash('sha256').update(list.join('\n')).update(String(page.source)).digest('hex').slice(0, 12);
        for (const f of statics) this.emitFile({ type: 'asset', fileName: `next/${f}`, source: read(f) });
        this.emitFile({
          type: 'asset', fileName: 'next/sw.js',
          source: read('sw.js').toString().replace('__VERSION__', version).replace('__FILES__', JSON.stringify(list)).replace('__OFF__', String(process.env.VITE_NEXT_SW === 'off')),
        });
      },
    },
  };
}
