/* The scripts the app runs in the holder map's page (ui/HolderMap.tsx):
 * plain strings, kept apart so test/mapdriver.test.mjs can run them. */

/* The page's host: it mounts the map from what the app hands it, keeps the
   bubbles where they are when the clusters arrive (the block's snapshot and
   seed hooks, as DiDo does), and reports its own errors back. */
export const DRIVER = `(function () {
  var stage = document.getElementById('stage'), loader = null, inited = false, mounted = false, last = null, want = null, fading = false;
  var post = function (m) { try { window.ReactNativeWebView.postMessage(JSON.stringify(m)); } catch (e) {} };
  /* a held finger moves the map, never selects its text (Android's Copy / Web search bar) */
  try { var ns = document.createElement('style'); ns.textContent = 'html,body,#stage,#stage *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}'; document.head.appendChild(ns); } catch (e) {}
  window.onerror = function (msg, src, line) { post({ t: 'error', msg: String(msg) + (line ? ' @' + line : '') }); };
  function note(text) { stage.innerHTML = '<p class="mono" style="padding:24px;text-align:center;line-height:1.6">' + String(text).replace(/[&<>]/g, '') + '</p>'; }
  /* the group pills read "A · 11.3%": the block writes "cluster A", the pill keeps the letter */
  var watched = null;
  function shorten(root) {
    var ns = root.querySelectorAll('.hm-idx .n');
    for (var i = 0; i < ns.length; i++) {
      var t = ns[i].firstChild;
      if (t && t.nodeType === 3 && /^cluster /.test(t.nodeValue)) t.nodeValue = t.nodeValue.replace(/^cluster /, '');
    }
  }
  function pills() {
    var idx = stage.querySelector('#holderIndex');
    if (!idx) return;
    shorten(idx);
    if (watched === idx || !window.MutationObserver) return;
    watched = idx;
    new MutationObserver(function () { shorten(idx); }).observe(idx, { childList: true, subtree: true });
  }
  function mount(data, info) {
    var api = window.HM.api(), snap = mounted && api && api.snapshot ? api.snapshot() : null;
    var canvas = stage.querySelector('#holderMapCanvas');
    if (!canvas) return;
    /* "scan wallet" on a bubble, as on dido.surf: the app opens its wallet
       screen. Offered for the addresses the wallet scan reads (EVM, Solana),
       as DiDo's walletOk does. */
    var hooks = {
      walletOk: function (a) { return /^0x[0-9a-fA-F]{40}$/.test(a || '') || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || ''); },
      onWallet: function (a) { post({ t: 'wallet', addr: String(a || '') }); }
    };
    if (snap) { hooks.seed = snap.seed; hooks.view = snap.view; }
    window.HM.initHolderMap(canvas, data, info, hooks);
    mounted = true;
    var btn = stage.querySelector('#holderFullscreen'); if (btn) btn.hidden = true;
    var a = window.HM.api(); if (a && a.setFullscreen) a.setFullscreen(true);
    pills();
    post({ t: 'mounted', full: !data.pending });
  }
  window.DIDO_MAP = { feed: function (st) {
    try {
      if (!window.HM) return post({ t: 'error', msg: 'the holder map did not load' });
      if (!inited) {
        stage.innerHTML = window.HM.holderSectionShellHtml(true);
        var l = stage.querySelector('#holderLoader');
        loader = l ? window.HM.holderLoader(l) : null;
        if (loader && loader.phase) loader.phase('base');
        inited = true;
      }
      var owners = st.base && st.base.top_owners ? st.base.top_owners.length : 0;
      if (st.state === 'failed' && !mounted && !owners) { if (loader && loader.stop) loader.stop(); return note(st.note || 'no holder map for this token.'); }
      var data = st.full ? st.full : (owners ? Object.assign({}, st.base, { pending: true, clusters: [], links: [] }) : null);
      if (!data) { if (st.base && loader && loader.phase) loader.phase('cluster'); return; }
      var kind = st.full ? 'full:' + (st.full.age_s || 0) : 'first';
      if (kind === last) return;
      last = kind;
      /* the loader fades before the first map: whatever arrives meanwhile
         waits for that one fade and is what gets mounted (a second finish()
         would mount at once, and the first one's late callback would then
         draw the older, groupless map over it) */
      want = { data: data, info: st.info };
      if (mounted || !loader || !loader.finish) mount(data, st.info);
      else if (!fading) { fading = true; loader.finish(function () { mount(want.data, want.info); }); }
    } catch (e) { post({ t: 'error', msg: String(e && e.message || e) }); }
  } };
  /* "Show on map" in the sheet's holder list: the camera flies to the wallet,
     framed with its group and wires, and lights them (the block's
     focusWallet, webapp 2.13.0); an older block opens its card instead. */
  window.DIDO_MAP.focus = function (addr) {
    try {
      var a = window.HM && window.HM.api();
      if (!a) return;
      if (a.focusWallet) a.focusWallet(addr);
      else if (a.openMenu) a.openMenu(addr);
    } catch (e) { post({ t: 'error', msg: String(e && e.message || e) }); }
  };
  post({ t: 'ready' });
})(); true;`;

/* The host can hold the page's frames while the map is covered (the token
   page's sheet raised over it, the full-screen chart or map over it), so
   the hidden map takes no frame from the chart. Set before the page loads,
   it wraps the browser's requestAnimationFrame: while held, a frame asked for
   waits in a queue and runs when the map shows again. The block itself is
   untouched; the map carries on exactly where it stopped. */
export const HOLD = `(function () {
  var raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
  var held = false, q = {}, n = 0;
  window.requestAnimationFrame = function (cb) {
    if (!held) return raf(cb);
    n += 1; var id = -n; q[id] = cb; return id;
  };
  window.cancelAnimationFrame = function (id) { if (id < 0) delete q[id]; else caf(id); };
  window.DIDO_HOLD = function (on) {
    held = !!on;
    if (held) return;
    var w = q; q = {};
    Object.keys(w).forEach(function (k) { raf(w[k]); });
  };
})(); true;`;
