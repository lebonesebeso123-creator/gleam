/* Tiny Supabase client using plain fetch (no third-party library to trust).
   Talks to GoTrue (/auth/v1) for accounts and PostgREST (/rest/v1) for data. */
(function () {
  'use strict';
  var cfg = window.GLEAM_CONFIG || {};
  var base = String(cfg.url || '').replace(/\/+$/, '');
  var enabled = /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base) && typeof cfg.anonKey === 'string' && cfg.anonKey.length > 20;
  var KEY = 'gleam2.session';
  var session = null;
  try { session = JSON.parse(localStorage.getItem(KEY)); } catch (e) { session = null; }
  if (!session || typeof session.access_token !== 'string' || !session.user || typeof session.user.id !== 'string') session = null;
  var refreshing = null;

  function store(s) { session = s; try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch (e) {} }
  function fromAuth(d) {
    return { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (d.expires_in || 3600), user: { id: d.user.id, email: d.user.email } };
  }
  function parse(r) {
    return r.text().then(function (t) {
      var d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { d = null; }
      if (!r.ok) {
        var m = (d && (d.msg || d.message || d.error_description || d.error)) || ('Request failed (' + r.status + ')');
        var err = new Error(String(m)); err.status = r.status; throw err;
      }
      return d;
    });
  }
  function ensure() {
    if (!session) return Promise.resolve();
    if (session.expires_at - Date.now() / 1000 > 60) return Promise.resolve();
    if (!refreshing) {
      refreshing = fetch(base + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: session.refresh_token }) })
        .then(parse).then(function (d) { store(fromAuth(d)); }).catch(function () { store(null); }).then(function () { refreshing = null; });
    }
    return refreshing;
  }
  function req(method, path, body, prefer) {
    return ensure().then(function () {
      var h = { apikey: cfg.anonKey, 'Content-Type': 'application/json', Authorization: 'Bearer ' + (session ? session.access_token : cfg.anonKey) };
      if (prefer) h.Prefer = prefer;
      return fetch(base + path, { method: method, headers: h, body: body == null ? undefined : JSON.stringify(body) });
    }).then(parse);
  }
  function q(table, query) { return '/rest/v1/' + table + (query ? '?' + query : ''); }

  window.GleamAPI = {
    enabled: enabled,
    user: function () { return session ? session.user : null; },
    signUp: function (email, password, handle) {
      return fetch(base + '/auth/v1/signup', { method: 'POST', headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, password: password, data: { handle: handle } }) })
        .then(parse).then(function (d) { if (d && d.access_token) { store(fromAuth(d)); return { signedIn: true }; } return { needsConfirm: true }; });
    },
    signIn: function (email, password) {
      return fetch(base + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: cfg.anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email, password: password }) })
        .then(parse).then(function (d) { store(fromAuth(d)); });
    },
    signOut: function () {
      var tok = session && session.access_token; store(null);
      if (!tok) return Promise.resolve();
      return fetch(base + '/auth/v1/logout', { method: 'POST', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + tok } }).catch(function () {});
    },
    select: function (table, query) { return req('GET', q(table, query)); },
    insert: function (table, row) { return req('POST', q(table), row, 'return=minimal'); },
    del: function (table, query) { return req('DELETE', q(table, query)); },
    patch: function (table, query, body) { return req('PATCH', q(table, query), body); },
    rpc: function (name, args) { return req('POST', '/rest/v1/rpc/' + name, args || {}); },
    photoUrl: function (path) { return /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(webp|jpg)$/.test(path) ? base + '/storage/v1/object/public/photos/' + path : ''; },
    upload: function (path, blob) {
      return ensure().then(function () {
        return fetch(base + '/storage/v1/object/photos/' + path, { method: 'POST', headers: { apikey: cfg.anonKey, Authorization: 'Bearer ' + (session ? session.access_token : cfg.anonKey), 'Content-Type': blob.type, 'cache-control': 'max-age=31536000' }, body: blob });
      }).then(parse);
    },
    removeFiles: function (paths) { return paths.length ? req('DELETE', '/storage/v1/object/photos', { prefixes: paths }) : Promise.resolve(); },
    listFiles: function (prefix) { return req('POST', '/storage/v1/object/list/photos', { prefix: prefix, limit: 1000 }); }
  };
})();
