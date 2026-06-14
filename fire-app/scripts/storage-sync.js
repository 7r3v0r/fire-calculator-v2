/**
 * StorageSync — makes the local server the source of truth for persistence,
 * while the 19 existing modules keep calling localStorage unchanged.
 *
 * Loaded FIRST in index.html. It:
 *   1. Wraps localStorage.setItem/removeItem so every write is mirrored to the
 *      server (debounced PUT /api/state). The synchronous localStorage call
 *      sites in the rest of the app keep working with no changes.
 *   2. On boot, hydrate() pulls GET /api/state and writes those values into
 *      localStorage (the local cache) BEFORE the app initialises.
 *   3. One-time migration: if the server is empty but this browser already has
 *      FIRE data (e.g. your existing data at http://localhost:8000), it seeds
 *      the server from localStorage.
 *   4. Graceful degradation: if the server is unreachable (app opened without
 *      it), it falls back to plain localStorage and the app still works.
 *
 * Values are stored on the server exactly as localStorage holds them (strings),
 * so the round-trip is lossless regardless of whether a value is JSON or a
 * plain string like 'dark' / '1'.
 */
(function () {
  'use strict';

  var STATE_URL = '/api/state';
  var FLUSH_MS = 600;

  var ls = window.localStorage;
  // Capture native methods up front (bound) so hydration writes don't echo back
  // to the server, and so our wrappers can still reach the real storage.
  var nativeSet = ls.setItem.bind(ls);
  var nativeRemove = ls.removeItem.bind(ls);
  var nativeGet = ls.getItem.bind(ls);

  var serverAvailable = false;
  var pending = {};        // key -> string value, or null for deletion
  var flushTimer = null;
  var flushFailures = 0;   // consecutive failed flushes (debounces the banner)

  function scheduleFlush() {
    if (flushTimer || !serverAvailable) return;
    flushTimer = setTimeout(flush, FLUSH_MS);
  }

  function flush() {
    flushTimer = null;
    var keys = Object.keys(pending);
    if (!serverAvailable || keys.length === 0) return;
    var batch = pending;
    pending = {};
    fetch(STATE_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(batch)
    }).then(function (res) {
      if (!res || !res.ok) throw new Error('PUT ' + STATE_URL + ' -> ' + (res && res.status));
      onSyncSuccess();   // connection is healthy — clear any offline banner
    }).catch(function () {
      // Re-queue failed keys (don't clobber newer pending writes).
      Object.keys(batch).forEach(function (k) {
        if (!(k in pending)) pending[k] = batch[k];
      });
      onSyncFailure();   // surface the outage once it's clearly not a blip
      scheduleFlush();
    });
  }

  // ---- Write-through wrappers (installed immediately, before app code runs) ----
  ls.setItem = function (key, value) {
    nativeSet(key, value);
    if (serverAvailable) { pending[key] = String(value); scheduleFlush(); }
  };
  ls.removeItem = function (key) {
    nativeRemove(key);
    if (serverAvailable) { pending[key] = null; scheduleFlush(); }
  };

  function dumpLocal() {
    var out = {};
    for (var i = 0; i < ls.length; i++) {
      var k = ls.key(i);
      if (k == null) continue;
      out[k] = nativeGet(k);
    }
    return out;
  }

  function putToServer(dump) {
    return fetch(STATE_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dump)
    });
  }

  function migrateLocalToServer() {
    var dump = dumpLocal();
    var n = Object.keys(dump).length;
    if (n === 0) return Promise.resolve();
    return putToServer(dump).then(function () {
      console.info('[StorageSync] migrated ' + n + ' key(s) from this browser to the server.');
    }).catch(function (e) {
      console.warn('[StorageSync] migration failed:', e && e.message);
    });
  }

  // Origins (ports) the app may have used before the move to the Node server.
  // 8000 = the old PowerShell/python launcher (where your data most likely is);
  // 3777 = the VS Code python launcher. We pull from these once, only when both
  // the server and this origin are empty.
  var OLD_ORIGINS = ['http://localhost:8000', 'http://localhost:3777'];

  function seedEmptyServer() {
    if (Object.keys(dumpLocal()).length) return migrateLocalToServer();
    // This origin is empty too — try previous origins via a hidden iframe bridge.
    return bridgeMigrate().then(function (dump) {
      var n = Object.keys(dump).length;
      if (!n) { console.info('[StorageSync] no previous data found to import.'); return; }
      Object.keys(dump).forEach(function (k) { nativeSet(k, dump[k]); });
      return putToServer(dump).then(function () {
        console.info('[StorageSync] imported ' + n + ' key(s) from a previous port. Welcome back!');
      });
    });
  }

  function bridgeMigrate() {
    var self = location.protocol + '//' + location.host;
    return OLD_ORIGINS.reduce(function (chain, origin) {
      return chain.then(function (acc) {
        if (acc && Object.keys(acc).length) return acc; // already got data
        if (origin === self) return acc;                // never bridge to ourselves
        return pullFromOrigin(origin);
      });
    }, Promise.resolve({}));
  }

  function pullFromOrigin(origin) {
    return new Promise(function (resolve) {
      if (!document.body) { resolve({}); return; }
      var done = false;
      var myOrigin = location.protocol + '//' + location.host;
      var iframe = document.createElement('iframe');
      iframe.style.display = 'none';
      function finish(dump) {
        if (done) return;
        done = true;
        window.removeEventListener('message', onMsg);
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        resolve(dump || {});
      }
      function onMsg(e) {
        if (e.origin !== origin || !e.data || e.data.type !== 'fire-migrate') return;
        finish(e.data.data);
      }
      window.addEventListener('message', onMsg);
      iframe.onerror = function () { finish({}); };
      iframe.src = origin + '/migrate-bridge.html#origin=' + encodeURIComponent(myOrigin);
      document.body.appendChild(iframe);
      // If the old server isn't running, no message arrives — give up quietly.
      setTimeout(function () { finish({}); }, 4000);
    });
  }

  // ---- Connectivity banner ----------------------------------------------------
  // When the server is unreachable the app silently falls back to plain
  // localStorage and mirrors NOTHING — edits made now would vanish if the browser
  // cache were cleared. That fallback used to be console-only; surface it so the
  // "not saving" state is never silent.
  var bannerEl = null;
  var bannerDismissed = false;

  function whenBody(cb) {
    if (document.body) cb();
    else document.addEventListener('DOMContentLoaded', cb, { once: true });
  }

  function ensureBannerStyles() {
    if (document.getElementById('storage-sync-banner-styles')) return;
    var style = document.createElement('style');
    style.id = 'storage-sync-banner-styles';
    style.textContent =
      '.fire-offline-banner{position:fixed;left:0;right:0;bottom:0;z-index:9998;' +
      'display:flex;align-items:center;justify-content:center;gap:12px;flex-wrap:wrap;' +
      'padding:10px 16px;font-size:14px;font-weight:600;font-family:inherit;' +
      'color:#1a1205;background:var(--accent-amber,#f59e0b);' +
      'box-shadow:0 -2px 12px rgba(0,0,0,0.25);}' +
      '.fire-offline-banner__msg{display:flex;align-items:center;gap:8px;}' +
      '.fire-offline-banner__btn{cursor:pointer;border:1px solid rgba(0,0,0,0.35);' +
      'background:rgba(0,0,0,0.08);color:#1a1205;border-radius:6px;padding:4px 12px;' +
      'font:600 13px inherit;}' +
      '.fire-offline-banner__btn[disabled]{opacity:0.6;cursor:default;}' +
      '.fire-offline-banner__btn:not([disabled]):hover{background:rgba(0,0,0,0.18);}' +
      '.fire-offline-banner__x{cursor:pointer;border:none;background:transparent;' +
      'color:#1a1205;font-size:18px;line-height:1;padding:0 4px;opacity:0.7;}' +
      '.fire-offline-banner__x:hover{opacity:1;}';
    document.head.appendChild(style);
  }

  function showOfflineBanner() {
    if (bannerDismissed) return;
    whenBody(function () {
      ensureBannerStyles();
      if (!bannerEl) {
        bannerEl = document.createElement('div');
        bannerEl.className = 'fire-offline-banner';
        bannerEl.setAttribute('role', 'alert');
        bannerEl.innerHTML =
          '<span class="fire-offline-banner__msg">' +
          '<span aria-hidden="true">⚠️</span>' +
          '<span>Offline &mdash; your changes are <u>not</u> being saved. ' +
          'Start the local server, then retry.</span></span>' +
          '<button type="button" class="fire-offline-banner__btn">Retry</button>' +
          '<button type="button" class="fire-offline-banner__x" aria-label="Dismiss">×</button>';
        bannerEl.querySelector('.fire-offline-banner__btn')
          .addEventListener('click', onRetryClick);
        bannerEl.querySelector('.fire-offline-banner__x')
          .addEventListener('click', function () { bannerDismissed = true; hideOfflineBanner(); });
        document.body.appendChild(bannerEl);
      }
      bannerEl.style.display = 'flex';
    });
  }

  function hideOfflineBanner() {
    if (bannerEl) bannerEl.style.display = 'none';
  }

  function onRetryClick() {
    var btn = bannerEl && bannerEl.querySelector('.fire-offline-banner__btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Retrying…'; }
    reconnect().then(function (ok) {
      if (!ok && btn) { btn.disabled = false; btn.textContent = 'Retry'; }
    });
  }

  function onSyncSuccess() {
    flushFailures = 0;
    hideOfflineBanner();
  }

  function onSyncFailure() {
    // Tolerate a single transient blip; only warn once it's clearly an outage.
    if (++flushFailures >= 2) showOfflineBanner();
  }

  // Re-establish the server connection after an offline stretch. Local storage is
  // the freshest copy while offline (the write-through wrapper skips queuing when
  // serverAvailable is false), so on reconnect we PUSH the full local dump up
  // rather than pulling — never clobber the user's offline edits with older
  // server state. Resolves true on success, false on failure.
  function reconnect() {
    var payload = dumpLocal();
    var queued = pending;                 // any deletions queued before going offline
    Object.keys(queued).forEach(function (k) { payload[k] = queued[k]; });
    pending = {};
    return putToServer(payload).then(function (res) {
      if (!res || !res.ok) throw new Error('PUT ' + STATE_URL + ' -> ' + (res && res.status));
      serverAvailable = true;
      onSyncSuccess();
      return true;
    }).catch(function () {
      // Restore what we cleared so nothing is dropped, and keep the warning up.
      Object.keys(queued).forEach(function (k) { if (!(k in pending)) pending[k] = queued[k]; });
      flushFailures = 2;
      showOfflineBanner();
      scheduleFlush();
      return false;
    });
  }

  function hydrate() {
    return fetch(STATE_URL, { method: 'GET' })
      .then(function (res) {
        if (!res.ok) throw new Error('GET /api/state -> ' + res.status);
        return res.json();
      })
      .then(function (serverState) {
        serverAvailable = true;
        var keys = Object.keys(serverState || {});
        if (keys.length === 0) {
          // Server has nothing yet — seed it from this browser, or, if this
          // origin is empty too, pull data from a previous origin/port.
          return seedEmptyServer();
        }
        // Server is the source of truth — overwrite the local cache.
        // Use nativeSet so these writes don't bounce straight back as PUTs.
        keys.forEach(function (k) {
          var v = serverState[k];
          nativeSet(k, typeof v === 'string' ? v : JSON.stringify(v));
        });
        console.info('[StorageSync] loaded ' + keys.length + ' key(s) from the server.');
      })
      .catch(function (err) {
        // No server (e.g. opened the file directly) — run offline on localStorage.
        serverAvailable = false;
        console.warn('[StorageSync] server unavailable — using local storage only. (' +
          (err && err.message) + ')');
      });
  }

  // Best-effort flush of in-flight writes when the tab closes.
  window.addEventListener('beforeunload', function () {
    if (!serverAvailable) return;
    var keys = Object.keys(pending);
    if (!keys.length) return;
    try {
      var blob = new Blob([JSON.stringify(pending)], { type: 'application/json' });
      navigator.sendBeacon(STATE_URL, blob); // server accepts POST for this
      pending = {};
    } catch (e) { /* nothing more we can do on unload */ }
  });

  var readyPromise = hydrate().then(function () {
    // hydrate() sets serverAvailable; warn now if we booted without a server.
    if (!serverAvailable) showOfflineBanner();
  });

  window.StorageSync = {
    hydrate: function () { return readyPromise; },
    ready: readyPromise,
    isServerAvailable: function () { return serverAvailable; },
    reconnect: reconnect,
    flush: flush
  };
})();
