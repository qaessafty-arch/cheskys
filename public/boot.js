// Runs before the app bundle. Kept as a same-origin file because the page's
// Content-Security-Policy does not allow inline scripts.

// The Falcon theme shows its wing mark on the loading screen. Only the saved theme
// id is read here, before the app loads; storage may be unavailable (private mode).
try {
  if (window.localStorage.getItem('chesskys_active_theme_id') === 'falcon') {
    document.documentElement.setAttribute('data-boot-brand', 'falcon');
  }
} catch (e) { /* no storage: default loading screen */ }

// Single Page Apps for GitHub Pages: restore the URL that 404.html encoded.
// The page's asset URLs are relative (./assets/...), and the browser resolves them
// against the address as each tag is read. Restoring a deeper path such as
// /a/b right away would send the app to /a/assets/..., so for those the address
// is restored once the page is parsed and the app reads the path from
// window.__chesskysRequestedPath meanwhile.
(function (l) {
  if (l.search && l.search[1] === '/') {
    var decoded = l.search.slice(1).split('&').map(function (s) {
      return s.replace(/~and~/g, '&');
    }).join('?');
    var target = l.pathname.slice(0, -1) + decoded + l.hash;
    var path = decoded.split('?')[0];
    if (path.slice(1).indexOf('/') === -1) {
      window.history.replaceState(null, null, target);
    } else {
      window.__chesskysRequestedPath = l.pathname.slice(0, -1) + path;
      document.addEventListener('DOMContentLoaded', function () {
        window.history.replaceState(null, null, target);
      });
    }
  }
}(window.location));

// Ask for the code of the screen being opened at the same time as the app itself. The build
// writes the list (vite.config.ts); without it the app asks for the screen when it needs it.
try {
  var screens = document.querySelector('meta[name="cheskys-screens"]');
  var files = screens && JSON.parse(screens.content)[window.location.pathname.split('/').pop()];
  (files || []).forEach(function (href) {
    var link = document.createElement('link');
    link.rel = 'modulepreload'; link.crossOrigin = ''; link.href = href;
    document.head.appendChild(link);
  });
} catch (e) { /* the app loads it later */ }

// Unsupported browser: the app is built for ES2022 (Chrome/Edge 93+, Firefox 92+,
// Safari 15.4+). Older engines cannot even parse it, which would leave a blank
// page; tell the player instead. Array.prototype.at and Object.hasOwn arrived
// with the same engines, so they stand in for the syntax we cannot test here.
(function () {
  var ok = typeof Promise === 'function' && typeof fetch === 'function' &&
    typeof Array.prototype.at === 'function' && typeof Object.hasOwn === 'function' &&
    'noModule' in document.createElement('script');
  if (ok) return;
  window.__chesskysUnsupported = true;
  var show = function () {
    var fallback = document.getElementById('app-loading-fallback');
    if (!fallback) return;
    var box = document.createElement('div');
    box.setAttribute('role', 'alert');
    box.style.cssText = 'max-width:440px;padding:24px;text-align:center;font-family:system-ui,sans-serif;';
    var title = document.createElement('h1');
    title.style.cssText = 'font-size:22px;margin:0 0 8px;color:#f3f4f6;';
    title.textContent = 'This browser is too old';
    var text = document.createElement('p');
    text.style.cssText = 'color:#b6bcc8;font-size:15px;line-height:1.5;margin:0;';
    text.textContent = 'Cheskys needs a recent version of Chrome, Edge, Firefox or Safari. Please update your browser and open Cheskys again.';
    box.appendChild(title); box.appendChild(text);
    while (fallback.firstChild) fallback.removeChild(fallback.firstChild);
    fallback.appendChild(box);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show); else show();
}());

// If the app fails before it renders, replace the loading screen with the error and a reload button.
window.addEventListener('error', function (e) {
  if (window.__chesskysUnsupported) return;
  var fallback = document.getElementById('app-loading-fallback');
  if (!fallback) return;
  var box = document.createElement('div');
  box.style.cssText = 'max-width:440px;padding:24px;border:1px solid rgba(239,68,68,0.3);border-radius:16px;background:rgba(15,23,42,0.95);text-align:center;';
  var icon = document.createElement('div');
  icon.style.cssText = 'font-size:28px;margin-bottom:12px;';
  icon.textContent = '☀️';
  var title = document.createElement('div');
  title.style.cssText = 'color:#ef4444;font-weight:700;font-size:14px;margin-bottom:8px;';
  title.textContent = 'Interface Notice';
  var message = document.createElement('div');
  message.style.cssText = 'color:#cbd5e1;font-size:12px;font-family:monospace;word-break:break-all;';
  message.textContent = e.message || 'Loading error';
  var reload = document.createElement('button');
  reload.style.cssText = 'margin-top:16px;padding:8px 16px;background:#f59e0b;color:#000;border:none;border-radius:8px;font-weight:700;font-size:12px;cursor:pointer;';
  reload.textContent = 'Reload';
  reload.addEventListener('click', function () { window.location.reload(); });
  box.append(icon, title, message, reload);
  fallback.replaceChildren(box);
});
