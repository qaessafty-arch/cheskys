import fs from 'node:fs';
import type { RequestHandler } from 'express';
import { pageMeta } from '../../src/system/pageMeta';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The built index.html with the title, description and address of the page that was asked for. */
export function pageHtml(html: string, pathname: string): string {
  const m = pageMeta(pathname);
  const title = esc(m.title), description = esc(m.description), url = esc(m.canonical);
  // Replacements are functions, so a "$" in a text is never read as a pattern.
  const out = html
    .replace(/<title>[^<]*<\/title>/, () => `<title>${title}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, (_, a) => a + description)
    .replace(/(<meta property="og:title" content=")[^"]*/, (_, a) => a + title)
    .replace(/(<meta property="og:description" content=")[^"]*/, (_, a) => a + description);
  if (m.index) {
    return out
      .replace(/(<meta property="og:url" content=")[^"]*/, (_, a) => a + url)
      .replace(/(<link rel="canonical" href=")[^"]*/, (_, a) => a + url);
  }
  // A page kept out of search must not also claim to be the home page.
  return out.replace(/<link rel="canonical"[^>]*>/, () => '<meta name="robots" content="noindex" />');
}

/** Answers every screen address with the app's page, described for that address. */
export function pageHandler(indexFile: string): RequestHandler {
  const html = fs.readFileSync(indexFile, 'utf8');
  return (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.type('html').send(pageHtml(html, req.path));
  };
}
