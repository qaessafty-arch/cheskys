import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';

/**
 * How long browsers keep the built files.
 *
 * Files under /assets have a hash of their content in the name, so a changed file is a new
 * name and the old one can be kept for good. The page itself and the scripts that keep their
 * name between releases are checked each time. Pictures, sounds and fonts keep their name too,
 * but an old copy does no harm for a day.
 */
export function cacheControlFor(filePath: string): string {
  const p = filePath.split(path.sep).join('/');
  if (/\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.[a-z0-9]+$/.test(p)) return 'public, max-age=31536000, immutable';
  if (/\.(png|jpe?g|webp|avif|svg|ico|gif|mp3|ogg|wav|m4a|mp4|webm|woff2?|ttf|glb|ktx2|hdr)$/i.test(p)) return 'public, max-age=86400';
  return 'no-cache';
}

export function staticCacheHeaders(res: Response, filePath: string): void {
  res.setHeader('Cache-Control', cacheControlFor(filePath));
}

/**
 * A missing built file is a 404, not the start page. An open tab that asks for a file of the
 * previous release would otherwise get HTML where it expects a script.
 */
export function missingAssets(req: Request, res: Response, next: NextFunction): void {
  if (!/^\/(assets|_vercel)\//.test(req.path)) return next();
  res.setHeader('Cache-Control', 'no-store');
  res.status(404).type('text/plain').send('Not found');
}

/** The server's own build sits in the same folder; it is not part of the website. */
export function hideServerFiles(req: Request, res: Response, next: NextFunction): void {
  let p = req.path;
  try { p = decodeURIComponent(p); } catch { /* malformed: compare as sent */ }
  if (!/\.cjs(\.map)?$|^\/server\.css/i.test(p)) return next();
  res.setHeader('Cache-Control', 'no-store');
  res.status(404).type('text/plain').send('Not found');
}
