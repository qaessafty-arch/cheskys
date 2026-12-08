// Loaded by 404.html. A separate file because the site's Content Security
// Policy allows only scripts from files, not scripts written inside the page.
// Served with HTTP 404 for unknown paths (Vercel, GitHub Pages). It sends the
// browser to the app with the path in the query string (?/path); boot.js puts
// the path back and the app shows its 404 page.
// Based on Single Page Apps for GitHub Pages (MIT, github.com/rafgraph/spa-github-pages).
(function (l) {
  // GitHub project pages live under /<repo>/; Vercel and custom domains at the root.
  var keep = /\.github\.io$/i.test(l.hostname) ? 1 : 0;
  // Already redirected once and still not found: stop here instead of looping.
  if (l.search.indexOf('?/') === 0) return;
  l.replace(
    l.protocol + '//' + l.host +
    l.pathname.split('/').slice(0, 1 + keep).join('/') + '/?/' +
    l.pathname.split('/').slice(1 + keep).join('/').replace(/&/g, '~and~') +
    (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') +
    l.hash
  );
}(window.location));
