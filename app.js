// ============================================================
//  Drive Gallery - the main code.
//  How it works, in simple words:
//   1. A customer opens  ...?id=CODE   (a short code made by the gallery maker).
//      With no code, the page is the gallery maker (it asks for your PIN).
//   2. We ask your Cloudflare Worker: "what is gallery CODE, and what photos are in it?"
//   3. We draw the photos in the layout you chose. Click one to see it big.
//  All the texts are in lang.js (English + Thai).
// ============================================================
(() => {
  const cfg = window.SITE_CONFIG || {};
  const $ = (id) => document.getElementById(id);
  const L = window.Lang;
  const t = (key, vars) => L.t(key, vars);

  // ---------- Default look (you can change these in config.js under DEFAULTS) ----------
  const LAYOUTS = ['grid', 'square', 'column', 'oneup'];
  const VERSION = (document.currentScript && document.currentScript.src.match(/\?v=\w+$/) || [''])[0];   // from index.html, so browsers never mix old and new files
  const THEMES = ['ethereal', 'beach', 'robin', 'echo']; // Overdriven Themes. Each one lives in theme-NAME.js and theme-NAME.css
  const D = Object.assign(
    { layout: 'grid', cols: 4, colsPhone: 2, gap: 6, dim: 50, blur: 0 },
    cfg.DEFAULTS || {}
  );
  if (!LAYOUTS.includes(D.layout)) D.layout = 'grid';

  // ---------- Read the page address ----------
  const params   = new URLSearchParams(location.search);
  const rawId    = params.get('id');                                  // new short links: ?id=CODE
  const code     = /^[a-z0-9]{6,16}$/.test(rawId || '') ? rawId : null;
  const legacyFolder = params.get('f');                               // old long links: ?f=FOLDER_ID&...
  const isPreview = params.get('preview') === '1';                    // the live preview inside the gallery maker

  // Inside LINE / Instagram / Facebook / TikTok's own browser, photos cannot be downloaded
  const ua = navigator.userAgent || '';
  const inLine = /\bLine\//i.test(ua);
  const inInstagram = /Instagram/i.test(ua);
  const inApp = inLine || inInstagram || /FBAN|FBAV|FB_IAB|TikTok|musical_ly|Bytedance/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isIos = /iPhone|iPad|iPod/.test(ua);
  const iosVersion = isIos ? Number((ua.match(/OS (\d+)_/) || [])[1]) || 0 : 0;
  let canLeave = inLine;     // can a button open the normal browser? (Instagram & co: decided when the Worker answers)

  // ---------- Things we keep track of ----------
  let G = null;              // the gallery on screen: { code, folderId, title, by, P }
  let items = [];            // every photo/video in the folder
  let visible = [];          // what the grid is showing right now
  let favs = new Set();      // ids of favorite photos
  let favKey = '';
  let showFavsOnly = false;
  let current = -1;          // which photo is open in the big viewer
  let lbOpen = false;
  let msgPrefix = null;      // which error message is on screen
  let statusState = '';      // '' | 'loading' | 'nofavs'
  let previewDevice = null;  // in the maker's preview: 'desktop' or 'phone'
  let adminRefresh = () => {};
  let theme = null;          // the running Overdriven Theme (null = the normal page)
  let tipStep = 0;           // which first-visit tip is showing (0 = none)

  // ============================================================
  //  Small helper functions
  // ============================================================
  const clamp = (v, def, min, max) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
  const hasWorker = () => cfg.WORKER_URL && !cfg.WORKER_URL.startsWith('PASTE_');
  const base = () => cfg.WORKER_URL.replace(/\/+$/, '');
  const isVideo = (f) => f.mimeType.startsWith('video/');
  const photosText = (n) => t(n === 1 ? 'photo.one' : 'photo.many', { n });
  const videosText = (n) => t(n === 1 ? 'video.one' : 'video.many', { n });

  // Get the folder ID out of a pasted Google Drive link
  function extractFolderId(text) {
    text = (text || '').trim();
    let m = text.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
    if (m) return m[1];
    m = text.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    if (m) return m[1];
    if (/^[a-zA-Z0-9_-]{20,}$/.test(text)) return text;   // user pasted only the ID
    return null;
  }

  // Thumbnail address at a chosen width (in pixels)
  function thumb(f, w) {
    if (f.thumbnailLink) return f.thumbnailLink.replace(/=s\d+$/, '=w' + w);
    return fallbackThumb(f, w);
  }
  function fallbackThumb(f, w) {
    return 'https://drive.google.com/thumbnail?id=' + f.id + '&sz=w' + w;
  }

  // Width / height of a photo, so the grid can leave the right amount of space
  function ratioOf(f) {
    const meta = f.imageMediaMetadata || f.videoMediaMetadata;
    if (meta && meta.width && meta.height) {
      let w = meta.width, h = meta.height;
      const rot = f.imageMediaMetadata && f.imageMediaMetadata.rotation;
      if (rot === 1 || rot === 3 || rot === 90 || rot === 270) { const x = w; w = h; h = x; }
      return w / h;
    }
    return 1.5; // unknown size: assume a normal 3:2 photo
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
      ta.remove(); return ok;
    }
  }

  // Show the top-bar buttons (favorites, download, send) only when a gallery is on screen
  function setActions(show) {
    $('actions').hidden = !show;
    $('btnHelp').hidden = !show;
    $('topbar').classList.toggle('has-actions', show);
  }

  // A full-page message (errors). We keep the message KEY so it can switch language.
  let msgDetail = '';        // technical details of an unexpected error, shown small so a customer can screenshot it
  function showMessage(prefix, detail) {
    msgPrefix = prefix;
    msgDetail = detail || '';
    $('setup').hidden = true;
    $('gallery').hidden = true;
    setActions(false);
    renderMessage();
  }
  function renderMessage() {
    if (!msgPrefix) return;
    const box = $('message');
    box.innerHTML = '';
    const h = document.createElement('h2'); h.textContent = t(msgPrefix + '.h');
    const p = document.createElement('p');  p.textContent = t(msgPrefix + '.t');
    box.append(h, p);
    if (msgDetail) {
      const d = document.createElement('p'); d.className = 'err-detail'; d.textContent = msgDetail;
      box.append(d);
    }
    box.hidden = false;
  }

  // ============================================================
  //  TALK TO YOUR CLOUDFLARE WORKER
  // ============================================================
  async function callWorker(url, opts) {
    const res = await fetch(url, opts);            // throws if the address is wrong or offline
    let body = {};
    try { body = await res.json(); } catch (_) {}
    if (!res.ok) {
      const e = new Error('Worker error');
      e.status = (body.error && body.error.status) || res.status;
      e.reason = body.error && body.error.reason;
      throw e;
    }
    return body;
  }
  const notWorker = () => { const e = new Error('Not the gallery Worker'); e.reason = 'notWorker'; return e; };

  async function fetchGallery(id) {
    // Give up after 45 s instead of showing "Loading" forever (slow or stuck connection)
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => { if (ctrl) ctrl.abort(); }, 45000);
    let body;
    try {
      body = await callWorker(base() + '/list?id=' + encodeURIComponent(id), ctrl ? { signal: ctrl.signal } : undefined);
    } catch (e) {
      if (ctrl && ctrl.signal.aborted) { const err = new Error('Timeout'); err.reason = 'timeout'; throw err; }
      throw e;
    } finally {
      clearTimeout(timer);
    }
    // The address answered, but not like our Worker: it isn't the gallery Worker.
    if (!Array.isArray(body.files) || !body.settings) throw notWorker();
    return body;
  }
  async function fetchLegacy(folder) {
    const body = await callWorker(base() + '/list?folder=' + encodeURIComponent(folder));
    if (!Array.isArray(body.files)) throw notWorker();
    return body;
  }

  // Which message to show for an error
  function errPrefix(e) {
    if (e.reason === 'galleryNotFound') return 'err.gnf';
    if (e.reason === 'legacyOff') return 'err.legacy';
    if (e.status === 404) return 'err.notfound';
    if (e.reason === 'notWorker') return 'err.notworker';
    if (e.reason === 'timeout') return 'err.slow';
    if (e.reason === 'originNotAllowed') return 'err.origin';
    if (e.reason === 'badFolderId') return 'err.badfolder';
    if (e.status === 403 && (e.reason === 'accessNotConfigured' || e.reason === 'SERVICE_DISABLED')) return 'err.apioff';
    if (e.status === 403 && (e.reason === 'forbidden' || e.reason === 'insufficientFilePermissions')) return 'err.private';
    if (e.status === 400 || e.status === 403 || e.status === 500) return 'err.server';
    return 'err.net';
  }

  // ============================================================
  //  GALLERY
  // ============================================================
  // Turn the stored settings into what the page needs.
  // `s` comes from the Worker (new links) or is built from the address (old links).
  function viewFrom(s, c) {
    return {
      code: c || null,
      folderId: s.f || null,
      title: s.t || '',
      by: s.by || '',
      P: {
        theme:     THEMES.includes(s.th) ? s.th : '',
        layout:    LAYOUTS.includes(s.l) ? s.l : D.layout,
        cols:      clamp(s.c, D.cols, 1, 8),             // photos per row on a computer
        colsPhone: clamp(s.m, D.colsPhone, 1, 4),        // photos per row on a phone
        gap:       clamp(s.g, D.gap, 0, 24),             // space between photos (px)
        dim:       clamp(s.dim, D.dim, 0, 90),           // how dark the background is (%)
        blur:      clamp(s.bl, D.blur, 0, 20),           // how blurry the background is (px)
        bg:        s.bg === 'none' || /^[A-Za-z0-9_-]{10,100}$/.test(s.bg || '') ? s.bg : 'auto',
        showTitle: s.st !== false,
        showBy:    s.sa !== false,
        allowDl:   s.dl !== false,
      },
    };
  }

  function legacySettings() {
    return {
      f: legacyFolder, t: params.get('t') || '', by: params.get('by') || cfg.DEFAULT_STUDIO_NAME || '',
      st: params.get('st') !== '0', sa: params.get('sa') !== '0', dl: params.get('dl') !== '0',
      l: params.get('l'), c: params.get('c'), m: params.get('m'), g: params.get('g'),
      dim: params.get('dim'), bl: params.get('bl'), bg: params.get('bg'),
    };
  }

  // ============================================================
  //  GET OUT OF LINE / INSTAGRAM / FACEBOOK'S OWN BROWSER
  //  LINE:                 "?openExternalBrowser=1" in the address.
  //  Instagram and others: a redirect made by the Worker (/out/CODE) to intent:// or x-safari-https://.
  //  iPhone below iOS 17:  no way out, so the customer copies the link.
  // ============================================================
  function outsideLink() {
    if (inLine) { const u = new URL(linkWithPicks()); u.searchParams.set('openExternalBrowser', '1'); return u.toString(); }
    const k = picksInLink();
    return base() + '/out/' + G.code + '?p=' + pickId + (k ? '&k=' + k : '');
  }

  // Change which text an element shows, in a way that survives switching ENG | TH
  function setText(el, key) { el.dataset.i18n = key; el.textContent = t(key); }

  function setupInApp(workerCanRedirect) {
    if (!inApp || isPreview) return;
    canLeave = inLine || !!(G.code && workerCanRedirect && (isAndroid || iosVersion >= 17));

    document.querySelectorAll('.js-outside').forEach((a) => {
      a.hidden = !canLeave;
      setText(a, isIos && !inLine ? 'inapp.openSafari' : 'inapp.open');
      a.addEventListener('click', () => { pushPicks(); a.href = outsideLink(); });   // set just before the tap goes through
    });
    document.querySelectorAll('.js-copylink').forEach((b) => {
      b.classList.toggle('primary', !canLeave);
      b.addEventListener('click', () => copyPicksLink(b, 'inapp.copy', 'inapp.copied'));
    });
    setText($('inAppHow'), canLeave ? 'inapp.with' : 'inapp.old');
    $('dlInApp').hidden = false;

    let closed = false, asked = true;
    try {
      closed = sessionStorage.getItem('inapp-closed') === '1';
      asked = sessionStorage.getItem('inapp-asked') === '1';
      sessionStorage.setItem('inapp-asked', '1');
    } catch (_) {}                                           // no storage: don't ask by itself, or it could ask forever
    $('inApp').hidden = closed;
    $('btnInAppClose').addEventListener('click', () => {
      $('inApp').hidden = true;
      try { sessionStorage.setItem('inapp-closed', '1'); } catch (_) {}
    });
    // Instagram: ask once by itself. If the customer says no, the gallery is still here behind the question.
    if (inInstagram && canLeave && !asked) setTimeout(() => { location.href = outsideLink(); }, 600);
  }

  async function copyPicksLink(button, label, done) {
    pushPicks();                                             // don't wait: iPhones only allow copying right after the tap
    const ok = await copyText(linkWithPicks());
    button.textContent = t(ok ? done : 'res.ctrlc');
    setTimeout(() => (button.textContent = t(label)), 2500);
  }

  // ============================================================
  //  OVERDRIVEN THEMES
  //  A theme replaces the whole customer page. Its two files are only downloaded when a gallery uses it.
  //  If they can't be loaded, the customer simply gets the normal page.
  // ============================================================
  const themeLoads = {};
  function loadTheme(name) {
    if (!THEMES.includes(name)) return Promise.resolve(null);
    if (!themeLoads[name]) {
      const css = document.createElement('link');
      css.rel = 'stylesheet'; css.href = 'theme-' + name + '.css' + VERSION;
      const js = document.createElement('script');
      js.src = 'theme-' + name + '.js' + VERSION;
      const loaded = (el) => new Promise((ok, no) => { el.onload = ok; el.onerror = no; document.head.appendChild(el); });
      themeLoads[name] = Promise.all([loaded(css), loaded(js)])
        .then(() => window.GalleryThemes[name])
        .catch(() => { css.remove(); return null; });
    }
    return themeLoads[name];
  }

  // The photos in the book intro: the background picture you chose (or the first photo), then others from the whole folder.
  // Customers who save data get only 4.
  function bookPhotos() {
    const photos = items.filter((f) => !isVideo(f));
    const first = photos.find((f) => f.id === G.P.bg) || photos[0];
    const n = Math.min(photos.length, navigator.connection && navigator.connection.saveData ? 4 : 26);
    return [...new Set([first, ...Array.from({ length: n }, (_, i) => photos[Math.floor((i * photos.length) / n)])])].filter(Boolean).slice(0, 26);
  }
  function themeIntro(bookCode) {
    // The first photo is large, the next ones medium, and the ones that race by are tiny (about 10 KB each)
    const address = (f, i) => {
      const w = i ? (i < 12 ? 400 : 240) : 800;
      return bookCode ? base() + '/page/' + bookCode + '/' + f.id + '?w=' + w : thumb(f, w);
    };
    return theme.intro({
      title: G.P.showTitle ? G.title || t('gallery') : '',
      by: G.P.showBy ? G.by : '',
      skip: t('tip.skip'),
      photos: bookPhotos().map(address),
      // Echo needs exactly the photos of the first screen: i = place on the page, w = how wide
      tile: (i, w) => (!visible[i] ? null : bookCode && !isVideo(visible[i]) ? base() + '/page/' + bookCode + '/' + visible[i].id + '?w=' + w : thumb(visible[i], w)),
    });
  }
  // Once per visit: not again after a reload, and not inside LINE/Instagram, where the customer is about to leave
  function introWanted() {
    if (inApp) return false;
    try {
      if (sessionStorage.getItem('intro:' + code)) return false;
      sessionStorage.setItem('intro:' + code, '1');
    } catch (_) {}
    return true;
  }

  async function initGallery() {
    $('brand').textContent = cfg.DEFAULT_STUDIO_NAME || t('gallery');
    if (isPreview) { initPreview(); return; }

    if (!hasWorker()) { showMessage('err.setup'); return; }

    // Inside LINE: ask LINE to open this page in the phone's own browser (Chrome/Safari). Once only.
    if (code) { loadFavs('favs:' + code); loadPickId(); }
    if (inLine && code && !params.has('openExternalBrowser')) {
      location.replace(outsideLink());                       // the favorites travel inside the address
      return;
    }

    $('gallery').hidden = false;
    statusState = 'loading'; renderStatus();

    // The link already says which theme to expect, so start in that look instead of flashing the normal page
    theme = await loadTheme(params.get('th'));
    if (theme) theme.start(true);

    let data, view;
    try {
      if (code) {
        data = await fetchGallery(code);
        view = viewFrom(data.settings, code);
      } else if (legacyFolder) {
        data = await fetchLegacy(legacyFolder);
        view = viewFrom(legacySettings(), null);
      } else {
        const e = new Error('No gallery'); e.reason = 'galleryNotFound'; e.status = 404; throw e;
      }
    } catch (e) {
      if (theme) { theme.stop(); theme = null; }
      showMessage(errPrefix(e));
      return;
    }

    L.hintCountry(data.country);                   // Thai visitors get Thai
    if (!data.files.length) { if (theme) { theme.stop(); theme = null; } showMessage('err.empty'); return; }
    try {
      const wanted = await loadTheme(view.P.theme);
      if (theme && theme !== wanted) theme.stop();           // the theme was switched off after the link was made
      theme = wanted;
      const book = theme && introWanted();
      if (theme) theme.start(!!book);
      statusState = '';
      applyView(view, data.files);
      initPicks();
      setupInApp(data.out);
      if (book) await themeIntro(G.code);
      startTips();
    } catch (e) {
      // Never leave the customer on "Loading": say what went wrong
      if (theme) { theme.stop(); theme = null; }
      showMessage('err.render', (e && e.name ? e.name + ': ' : '') + (e && e.message ? e.message : String(e)));
    }
  }

  // The live preview inside the gallery maker: the maker sends us the photos and settings.
  function initPreview() {
    document.body.classList.add('preview-mode');
    $('gallery').hidden = false;
    let started = null;                                      // the theme this preview was opened with
    let ready = false, latest = null;
    window.addEventListener('message', async (e) => {
      if (e.origin !== location.origin || !e.data || e.data.type !== 'gallery-preview' || !e.data.settings) return;
      previewDevice = e.data.device || null;
      statusState = '';
      const view = viewFrom(e.data.settings, null);
      if (started !== null && started !== view.P.theme) { location.reload(); return; }   // theme switched: start fresh
      latest = view;
      if (started === null) {
        started = view.P.theme;
        theme = await loadTheme(started);
        if (theme) theme.start(true);
        ready = true;
        applyView(latest, e.data.files);
        if (theme && items.length) themeIntro(e.data.code);
      } else if (ready) applyView(view, e.data.files);        // files are only sent when they change
    });
    parent.postMessage({ type: 'preview-ready' }, location.origin);
  }

  // Put a gallery on screen (or update it after a settings change)
  function applyView(v, files) {
    const prev = G;
    G = v;
    if (theme) G.P.layout = 'spreads';                       // themes have their own way of showing the photos
    if (files) { items = files; items.forEach((f) => { f.ratio = ratioOf(f); }); }
    if (!items.length) return;

    const key = 'favs:' + (G.code || G.folderId || 'x');
    if (key !== favKey) loadFavs(key);

    $('message').hidden = true; msgPrefix = null;
    $('gallery').hidden = false;
    renderHeader();
    renderStatus();
    if (!theme) setupBackground();
    $('btnDownloadAll').hidden = !(G.P.allowDl && cfg.SHOW_DOWNLOAD_ALL !== false && G.folderId);
    $('btnSend').classList.toggle('primary', $('btnDownloadAll').hidden);      // no downloads here? Then sending is the main button and gets the text
    setActions(true);
    updateFavCount();
    if (files || !prev || prev.P.layout !== G.P.layout) renderGrid(); else applyLayout();
    renderContactFooter();
  }

  // Title, studio name and photo count
  function renderHeader() {
    const P = G.P;
    const title = G.title || t('gallery');
    const showBy = P.showBy && !!G.by;
    $('title').textContent = title;
    $('title').hidden = !P.showTitle;
    $('by').textContent = G.by ? t('by', { name: G.by }) : '';
    $('by').hidden = !showBy;
    $('hero').classList.toggle('compact', !P.showTitle && !showBy);
    $('brand').textContent = G.by || cfg.DEFAULT_STUDIO_NAME || t('gallery');
    if (!isPreview) document.title = title + (G.by ? ' – ' + G.by : '');

    const photos = items.filter((f) => !isVideo(f)).length;
    const videos = items.length - photos;
    $('count').textContent = photosText(photos) + (videos ? ' · ' + videosText(videos) : '');
  }

  function renderStatus() {
    if (statusState === 'loading') $('status').textContent = t('loading');
    else if (statusState === 'nofavs') $('status').textContent = t('noFavs');
    else $('status').textContent = '';
  }

  // The whole-page background picture, with its darkness and blur
  let bgToken = 0;
  function setupBackground() {
    const P = G.P, layer = $('bgLayer');
    layer.style.setProperty('--dim', String(P.dim / 100));
    layer.style.setProperty('--blur', P.blur + 'px');
    if (P.bg === 'none') { layer.hidden = true; return; }

    const photos = items.filter((f) => !isVideo(f));
    const pick = (P.bg !== 'auto' && photos.find((f) => f.id === P.bg)) || photos[0];   // chosen photo, or the first one
    if (!pick) { layer.hidden = true; return; }

    const src = thumb(pick, 1600);
    if (layer.dataset.src === src) { layer.hidden = false; return; }

    // Load the picture first, then show it (so it doesn't flash)
    const token = ++bgToken;
    const probe = new Image();
    probe.onload = () => {
      if (token !== bgToken) return;
      $('bgImg').style.backgroundImage = 'url("' + probe.src + '")';
      layer.dataset.src = src;
      layer.hidden = false;
    };
    probe.onerror = () => {
      if (!probe.dataset.retry) { probe.dataset.retry = '1'; probe.src = fallbackThumb(pick, 1600); }
    };
    probe.src = src;
  }

  // Tell the grid how many photos per row, and how big the gaps are
  // How many photos per row right now (computer vs phone)
  const isWide = () => (previewDevice ? previewDevice === 'desktop' : window.innerWidth > 800);
  function currentCols() { return isWide() ? G.P.cols : G.P.colsPhone; }

  function applyLayout() {
    const grid = $('grid');
    if (!grid || !G || !visible.length) return;
    const P = G.P;
    const cols = currentCols();
    grid.style.setProperty('--cols', cols);
    grid.style.setProperty('--gap', P.gap + 'px');

    if (P.layout === 'grid') {
      // Pick a row height so that about `cols` photos fit in each row
      const inner = grid.clientWidth - 2 * P.gap;
      if (inner > 0) {
        const avg = visible.reduce((s, f) => s + Math.min(2.5, Math.max(0.5, f.ratio)), 0) / visible.length;
        const rowH = (inner - P.gap * (cols - 1)) / (cols * avg);
        grid.style.setProperty('--row-h', Math.round(Math.min(700, Math.max(80, rowH))) + 'px');
      }
    }
    // Column layout is built from separate columns, so a new column count means drawing them again
    if (P.layout === 'column' && grid.dataset.cols !== String(cols)) renderGrid(true);
    if (P.layout === 'spreads' && grid.dataset.wide !== String(isWide())) renderGrid(true);
  }

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(applyLayout, 150);
  });

  // ---------- Drawing the photos ----------
  // A gallery can have thousands of photos. Drawing them all at once makes phones crawl,
  // so we draw BATCH photos first and the next BATCH whenever the customer scrolls near the end.
  const BATCH = 48;
  let shown = 0;               // how many of `visible` are on the screen so far
  let colHeights = [];         // Column layout: how tall each column is so far
  let moreObserver = null;

  // Thumbnail width to ask Google for: just sharp enough for the tile, not bigger (saves a lot of data)
  function thumbWidth() {
    if (G.P.layout === 'oneup') return 1400;
    const tile = ($('grid').clientWidth || window.innerWidth) / currentCols();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const wide = G.P.layout === 'grid' ? 1.2 : 1;          // Photo Grid: wide photos get wider tiles
    return Math.min(800, Math.max(160, Math.ceil((tile * dpr * wide) / 80) * 80));
  }

  function renderGrid(keepShown) {
    visible = showFavsOnly ? items.filter((f) => favs.has(f.id)) : items;
    const grid = $('grid');
    const want = keepShown ? shown : 0;
    grid.innerHTML = '';
    grid.className = 'grid layout-' + G.P.layout;
    shown = 0;

    statusState = !visible.length && showFavsOnly ? 'nofavs' : '';
    renderStatus();

    if (G.P.layout === 'column') {
      // Real columns (instead of CSS columns) so photos never jump between columns while more are added
      const cols = currentCols();
      grid.dataset.cols = String(cols);
      colHeights = new Array(cols).fill(0);
      for (let c = 0; c < cols; c++) {
        const col = document.createElement('li');
        col.className = 'col';
        col.appendChild(document.createElement('ul'));
        grid.appendChild(col);
      }
    }
    grid.dataset.wide = String(isWide());
    applyLayout();            // sets columns, spacing and row height before the first photos appear
    renderMore();
    while (shown < want && shown < visible.length) renderMore();
    watchMore();
  }

  // Draw the next batch
  function renderMore() {
    const grid = $('grid');
    const end = Math.min(shown + BATCH, visible.length);
    if (G.P.layout === 'spreads') { renderSpreads(grid, end); return; }
    const thumbW = thumbWidth();
    const lists = G.P.layout === 'column' ? grid.querySelectorAll('.col > ul') : null;
    const frag = lists ? null : document.createDocumentFragment();
    for (let i = shown; i < end; i++) {
      const li = makeTile(visible[i], i, thumbW);
      if (lists) {
        let c = 0;                                                 // put it in the shortest column
        for (let k = 1; k < colHeights.length; k++) if (colHeights[k] < colHeights[c]) c = k;
        lists[c].appendChild(li);
        colHeights[c] += 1 / visible[i].ratio;
      } else {
        frag.appendChild(li);
      }
    }
    if (frag) grid.appendChild(frag);
    shown = end;
    $('more').hidden = shown >= visible.length;
  }

  // Themes: rows that change in height like the pages of a photo book. No photo is ever cropped.
  // Each number is how wide a row should be compared to its height, so 1.2 is one big photo and 5 is a low strip.
  const RHYTHM = { true: [3.4, 4.6, 2.4, 4, 5.2], false: [1.3, 2.3, 1.2, 1.9, 2.6] };
  function renderSpreads(grid, end) {
    const wide = isWide();
    const full = (grid.clientWidth || window.innerWidth) * Math.min(window.devicePixelRatio || 1, 2);
    while (shown < end) {
      const n = grid.children.length;
      const goal = RHYTHM[wide][n % 5];
      let last = shown, sum = 0;
      while (last < visible.length && sum < goal * 0.8) sum += visible[last++].ratio;

      const row = document.createElement('li');
      row.className = 'spread' + (n % 5 === 2 ? (n % 2 ? ' lean-right' : ' lean-left') : '');
      const ul = document.createElement('ul');
      if (sum < goal * 0.8) ul.style.width = Math.max(40, (sum / goal) * 100) + '%';   // a short last row isn't blown up
      for (; shown < last; shown++) {
        const w = Math.ceil(((visible[shown].ratio / sum) * full) / 80) * 80;
        ul.appendChild(makeTile(visible[shown], shown, Math.min(1200, Math.max(240, w))));
      }
      row.appendChild(ul);
      grid.appendChild(row);
      theme.watch(row);
    }
    $('more').hidden = shown >= visible.length;
  }

  // Ask the browser to tell us when the end of the grid is near
  function watchMore() {
    const more = $('more');
    if (!('IntersectionObserver' in window)) {               // very old browser: just draw everything
      while (shown < visible.length) renderMore();
      return;
    }
    if (!moreObserver) {
      moreObserver = new IntersectionObserver((entries) => {
        if (!entries.some((e) => e.isIntersecting) || shown >= visible.length) return;
        renderMore();
        moreObserver.unobserve(more); moreObserver.observe(more);  // check again: still near the end?
      }, { rootMargin: '1500px 0px' });
    }
    moreObserver.unobserve(more); moreObserver.observe(more);
  }

  // One photo tile
  function makeTile(f, i, thumbW) {
    const li = document.createElement('li');
    li.className = 'tile';
    li.dataset.i = i;                                // position in `visible` (the tile order on screen is not always the same)
    li.style.setProperty('--r', f.ratio.toFixed(4));

    const open = document.createElement('button');
    open.className = 'open'; open.type = 'button';
    open.setAttribute('aria-label', f.name);
    open.addEventListener('click', () => openLightbox(i));

    const img = document.createElement('img');
    img.alt = f.name; img.loading = 'lazy'; img.decoding = 'async';
    img.addEventListener('load', () => img.classList.add('loaded'));
    img.addEventListener('error', () => {
      if (!img.dataset.retry) { img.dataset.retry = '1'; img.src = fallbackThumb(f, thumbW); }
    });
    img.src = thumb(f, thumbW);
    open.appendChild(img);
    li.appendChild(open);

    if (isVideo(f)) {
      const b = document.createElement('div');
      b.className = 'badge';
      b.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12"><path d="M7 4l13 8-13 8z"/></svg>';
      li.appendChild(b);
    }

    const nm = document.createElement('div');
    nm.className = 'name'; nm.textContent = f.name;
    li.appendChild(nm);

    const fav = document.createElement('button');
    fav.className = 'fav' + (favs.has(f.id) ? ' on' : '');
    fav.type = 'button';
    fav.setAttribute('aria-label', t('lb.fav'));
    fav.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" class="heart-icon"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 2.6 5 6 5c2 0 3.4 1.1 4 2.2h4C14.6 6.1 16 5 18 5c3.4 0 5.1 3.4 3.6 6.8C19.5 16.4 12 21 12 21z"/></svg>';
    fav.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFav(f.id);
      if (showFavsOnly) renderGrid(); else fav.classList.toggle('on', favs.has(f.id));
    });
    li.appendChild(fav);
    return li;
  }

  // ============================================================
  //  FAVORITES
  // ============================================================
  function loadFavs(key) {
    favKey = key;
    try { favs = new Set(JSON.parse(localStorage.getItem(favKey) || '[]')); } catch (_) { favs = new Set(); }
  }
  function toggleFav(id) {
    if (favs.has(id)) favs.delete(id); else favs.add(id);
    try { localStorage.setItem(favKey, JSON.stringify([...favs])); } catch (_) {}
    updateFavCount();
    syncAddress();
    schedulePush();
    if (tipStep === 1 && favs.has(id)) showTip(2);           // first heart tapped: on to the next tip
  }
  function updateFavCount() { $('favCount').textContent = favs.size; }

  // ============================================================
  //  KEEP FAVORITES WHEN THE CUSTOMER CHANGES BROWSER
  //  (e.g. LINE's browser -> Safari/Chrome on the same phone; browsers cannot share their storage)
  //  Each customer gets a random "picks id". It is kept in the page address (?p=...), so when the
  //  customer taps "Open in browser", the new browser gets the same id and asks the Worker for the favorites.
  //  When leaving an app like Instagram, the picked photos ALSO travel inside the address (&k=...), because
  //  the Worker's storage can be up to a minute behind and Instagram may close before the list is sent.
  // ============================================================
  const PICK_RE = /^[a-z0-9]{10,20}$/;
  const TAIL = 8;             // the last 8 letters of a photo's id are enough to recognise it inside one gallery
  let pickId = null;          // this customer's picks id for this gallery
  let pickIsNew = false;      // true when the address brought a picks id this browser didn't know
  let pushTimer = null;
  let lastPushed = '';        // what the server already has (so we only send changes)

  function newPickId() {
    const a = new Uint8Array(12);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
    else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
    return Array.from(a, (b) => (b % 36).toString(36)).join('');
  }

  // All picked photos as one short text. Too many for an address (over 250)? Then only the Worker's list is used.
  function picksInLink() {
    return favs.size && favs.size <= 250 ? [...favs].map((id) => id.slice(-TAIL)).join('') : '';
  }

  // The page address with the favorites in it, and without LINE's "open in browser" switch
  function linkWithPicks() {
    const u = new URL(location.href);
    u.searchParams.delete('openExternalBrowser');
    if (pickId) u.searchParams.set('p', pickId);
    const k = picksInLink();
    if (k) u.searchParams.set('k', k); else if (G) u.searchParams.delete('k');
    return u.toString();
  }

  // Keep the picks id in the address bar. Inside an app, keep the picks there too, for the app's own "open in browser" menu.
  function syncAddress() {
    if (!pickId || isPreview) return;
    try {
      const u = new URL(linkWithPicks());
      if (!inApp) u.searchParams.delete('k');
      if (params.has('openExternalBrowser')) u.searchParams.set('openExternalBrowser', '1');
      history.replaceState(null, '', u.toString());
    } catch (_) {}
  }

  function loadPickId() {
    const fromUrl = PICK_RE.test(params.get('p') || '') ? params.get('p') : null;
    let stored = null;
    try { stored = localStorage.getItem('pick:' + code); } catch (_) {}
    if (!PICK_RE.test(stored || '')) stored = null;
    pickId = fromUrl || stored || newPickId();
    pickIsNew = !!fromUrl && fromUrl !== stored;
    try { localStorage.setItem('pick:' + code, pickId); } catch (_) {}
  }

  // Send the favorites to the Worker (only when they changed). Silent if it fails: the phone still has them.
  function pushPicks() {
    clearTimeout(pushTimer);
    if (!pickId || !G || !G.code) return Promise.resolve();
    const body = JSON.stringify({ code: G.code, id: pickId, favs: [...favs] });
    if (body === lastPushed) return Promise.resolve();
    lastPushed = body;
    return fetch(base() + '/picks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
      keepalive: body.length < 60000,                      // lets it finish even if the page is closing
    }).then((r) => { if (!r.ok) lastPushed = ''; }).catch(() => { lastPushed = ''; });
  }
  function schedulePush() {
    if (!pickId) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(pushPicks, 2500);               // wait until they stop tapping hearts
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') pushPicks(); });
  window.addEventListener('pagehide', pushPicks);

  async function initPicks() {
    if (isPreview || !G || !G.code) return;
    const before = favs.size;
    const k = params.get('k') || '';
    if (/^(?:[\w-]{8})+$/.test(k)) {                         // the picks came inside the address: use them right away
      const tails = new Set(k.match(/.{8}/g));
      items.forEach((f) => { if (tails.has(f.id.slice(-TAIL))) favs.add(f.id); });
    } else if (params.has('p') && (pickIsNew || !favs.size)) {   // only the id came: ask the Worker for the list
      syncAddress();
      try {
        const r = await callWorker(base() + '/picks?code=' + encodeURIComponent(G.code) + '&id=' + encodeURIComponent(pickId));
        const known = new Set(items.map((f) => f.id));
        (r.favs || []).forEach((id) => { if (known.has(id)) favs.add(id); });
      } catch (_) {}
    }
    syncAddress();
    if (favs.size !== before) {
      try { localStorage.setItem(favKey, JSON.stringify([...favs])); } catch (_) {}
      updateFavCount(); syncTileHearts();
      if (showFavsOnly) renderGrid();
    }
    if (favs.size) schedulePush();                          // make sure the server has what this phone has
  }

  $('btnFavFilter').addEventListener('click', () => {
    showFavsOnly = !showFavsOnly;
    $('btnFavFilter').classList.toggle('active', showFavsOnly);
    renderGrid();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // ---------- Contact links (Instagram, LINE, email) ----------
  // Turns what you typed in config.js into real links.
  function contactLinks() {
    const out = [];
    const isUrl = (s) => /^https?:\/\//i.test(s);

    const ig = (cfg.CONTACT_INSTAGRAM || '').trim();
    if (ig) {
      out.push({
        key: 'instagram', label: 'Instagram',
        href: isUrl(ig) ? ig : 'https://instagram.com/' + encodeURIComponent(ig.replace(/^@/, ''))
      });
    }

    const line = (cfg.CONTACT_LINE || '').trim();
    if (line) {
      let href;
      if (isUrl(line)) href = line;                                              // full link
      else if (line.startsWith('@')) href = 'https://line.me/R/ti/p/' + encodeURIComponent(line);  // Official Account
      else href = 'https://line.me/ti/p/~' + encodeURIComponent(line);          // personal LINE ID
      out.push({ key: 'line', label: 'LINE', href });
    }

    const mail = (cfg.CONTACT_EMAIL || '').trim();
    if (mail) out.push({ key: 'email', label: t('contact.email'), href: 'mailto:' + mail });

    return out;
  }

  // Buttons at the bottom of the gallery
  function renderContactFooter() {
    const links = contactLinks();
    if (!links.length || !G) return;
    $('contactText').textContent = G.by ? t('contact.by', { name: G.by }) : t('contact.generic');
    const box = $('contactLinks');
    box.innerHTML = '';
    links.forEach((c) => {
      const a = document.createElement('a');
      a.className = 'btn';
      a.textContent = c.label;
      a.href = c.href;
      if (c.key !== 'email') { a.target = '_blank'; a.rel = 'noopener'; }
      box.appendChild(a);
    });
    $('contact').hidden = false;
  }

  // Buttons inside the "Send my picks" popup
  function renderSendContacts(names) {
    const box = $('sendContacts');
    box.innerHTML = '';
    const links = contactLinks();
    $('sendContactHint').hidden = !(links.length && names.length);
    if (!names.length) return;

    const title = (G && G.title) || t('gallery');
    links.forEach((c) => {
      const a = document.createElement('a');
      a.className = 'btn';
      a.textContent = c.key === 'email' ? t('send.email') : t('send.open', { name: c.label });
      if (c.key === 'email') {
        a.href = c.href
          + '?subject=' + encodeURIComponent(t('send.mail.subject', { title }))
          + '&body=' + encodeURIComponent(t('send.mail.body') + '\n\n' + names.join('\n'));
      } else {
        a.href = c.href; a.target = '_blank'; a.rel = 'noopener';
        a.addEventListener('click', () => copyText(names.join('\n')));  // copy the list, then they paste it in the chat
      }
      box.appendChild(a);
    });
  }

  // ============================================================
  //  DOWNLOADS: "My favorites" or "All photos". No zip, every photo is its own file.
  //
  //  Computers and Android: the photos are saved one after another, like pressing the download arrow many times.
  //                         The browser asks once if this site may download several files.
  //  iPhone and iPad:       Safari can't do that, so the photos go to the share sheet in groups ("Save 10 Images").
  //  Each photo is one request to your Worker.
  // ============================================================
  const TRIES = 3;                               // attempts for each photo
  const BIG_FILE = 200 * 1024 * 1024;            // long videos go straight to the disk instead of through memory
  const GROUP = 10, GROUP_BYTES = 100 * 1024 * 1024;   // iPhone: photos per tap
  const apple = isIos || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);      // new iPads say they are a Mac
  const useShare = (() => {
    try { return apple && navigator.canShare({ files: [new File(['x'], 'x.jpg', { type: 'image/jpeg' })] }); } catch (_) { return false; }
  })();
  let job = null;                                // the download that is running (or just finished)

  const fileBytes = (f) => Number(f.size) || 0;
  const bytesOf = (files) => files.reduce((n, f) => n + fileBytes(f), 0);
  function fmtSize(n) {
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + ' MB';
    return (n / 1073741824).toFixed(1) + ' GB';
  }
  function namesText(names) {
    const shown = names.slice(0, 5).join(', ');
    return names.length > 5 ? shown + ' +' + (names.length - 5) : shown;
  }
  // "12 photos, 2 videos"
  function whatText(files) {
    const v = files.filter(isVideo).length;
    const p = files.length - v;
    return [p ? photosText(p) : '', v ? videosText(v) : ''].filter(Boolean).join(', ');
  }
  const whereText = () => t(useShare ? 'dl.where.ios' : apple ? 'dl.where.files' : isAndroid ? 'dl.where.android' : 'dl.where.pc');

  // Old long links have no code, so they can only open Google Drive
  const canDownload = () => !!(G && G.code && G.P.allowDl);
  const working = () => !!job && (job.state === 'busy' || job.state === 'ready');
  const chosen = (scope) => items.filter((f) => (scope === 'all' || favs.has(f.id)) && ($('dlVideos').checked || !isVideo(f)));

  function openDownload() {
    if (!G) return;
    if (!working()) job = null;
    ['btnOpenDrive', 'dlDriveLink'].forEach((id) => { $(id).href = 'https://drive.google.com/drive/folders/' + encodeURIComponent(G.folderId || ''); });
    renderDl();
    $('dlModal').hidden = false;
  }
  function closeDownload() {
    if (working()) stopJob('cancelled');         // closing the window stops the downloading
    $('dlModal').hidden = true;
  }

  function renderDl() {
    const show = canDownload() || isPreview;
    $('dlNew').hidden = !show;
    $('dlDriveCard').hidden = show;
    if (!show) return;

    $('dlVideosWrap').hidden = !items.some(isVideo);
    $('dlVideos').disabled = working();
    $('btnDlHelp').hidden = isPreview || working();        // opening the guide closes this window, which would stop the download
    [['btnDlFavs', 'favs'], ['btnDlAll', 'all']].forEach(([id, scope]) => {
      const files = chosen(scope);
      $(id).disabled = !files.length || working() || isPreview || inApp;
      $(id).querySelector('span').textContent = files.length ? t('dl.summary', { what: whatText(files), size: fmtSize(bytesOf(files)) })
        : scope === 'favs' ? t('dl.noFavs') : '';
    });
    $('dlHint').textContent = t(useShare ? 'dl.hint.ios' : 'dl.hint');
    $('dlBig').hidden = !((apple || isAndroid) && bytesOf(chosen('all')) > 2 * 1024 * 1024 * 1024);
    renderJob();
  }

  // The progress part of the window
  function renderJob() {
    const j = job;
    $('dlJob').hidden = !j;
    if (!j) return;
    const total = j.files.length;
    $('dlBar').style.width = Math.round((j.done / total) * 100) + '%';
    const saved = total - j.failed.length;
    $('dlState').textContent =
        j.state === 'busy' ? t('dl.busy', { done: j.done, total })
      : j.state === 'ready' ? t('dl.ready', { from: j.done + 1, to: j.done + j.group.length, total })
      : j.state === 'cancelled' ? t('dl.cancelled')
      : saved ? t('dl.done', { what: whatText(j.files.filter((f) => !j.failed.includes(f))) }) : t('dl.error');
    $('dlWhere').hidden = !(j.state === 'done' && saved);
    $('dlWhere').textContent = whereText();
    $('btnDlSave').hidden = j.state !== 'ready';
    $('btnDlSave').textContent = t('dl.save', { n: j.group.length });
    $('btnDlNext').hidden = !(j.state === 'ready' && j.shared);
    $('btnDlCancel').hidden = !working();
    $('btnDlAgain').hidden = !(j.state === 'done' && j.failed.length);
    $('dlWarn').hidden = !(j.state === 'done' && j.failed.length);
    $('dlWarn').textContent = t('dl.failed', { n: j.failed.length, names: namesText(j.failed.map((f) => f.name)) });
  }

  const wait = (ms, signal) => new Promise((resolve) => {
    const id = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(id); resolve(); }, { once: true });
  });
  const fileUrl = (f) => base() + '/file/' + encodeURIComponent(G.code) + '/' + encodeURIComponent(f.id);

  // Get ONE original photo from the Worker and check it arrived whole
  async function fetchFile(f, signal) {
    let lastErr;
    for (let attempt = 0; attempt < TRIES; attempt++) {
      if (signal.aborted) throw new Error('cancelled');
      try {
        const res = await fetch(fileUrl(f), { signal });
        if (!res.ok) { const e = new Error('HTTP ' + res.status); e.status = res.status; throw e; }
        const blob = await res.blob();
        const want = fileBytes(f);
        if (want && blob.size !== want) throw new Error('incomplete');      // cut off half-way: try again
        return blob;
      } catch (e) {
        lastErr = e;
        if (signal.aborted || e.status === 404 || e.status === 403 && attempt > 0) break;
        await wait(700 * (attempt + 1), signal);
      }
    }
    throw lastErr;
  }

  function saveFile(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5 * 60 * 1000);
  }
  // A long video: let the browser download it by itself (in a hidden frame, so the page stays open)
  function saveDirect(f) {
    const frame = document.createElement('iframe');
    frame.hidden = true;
    frame.src = fileUrl(f) + '?dl=1';
    document.body.appendChild(frame);
  }

  function startJob(files) {
    if (!files.length || working()) return;
    const j = { files, next: 0, done: 0, failed: [], group: [], shared: false, state: 'busy', ctrl: new AbortController(), lock: null };
    job = j;
    // Keep the screen on: a sleeping phone stops downloading
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then((l) => { if (working() && job === j) j.lock = l; else l.release(); }).catch(() => {});
    renderDl();
    $('dlJob').scrollIntoView({ block: 'nearest' });
    if (useShare) nextGroup(j); else saveAll(j);
  }
  function stopJob(state) {
    const j = job;
    j.state = state;
    if (state === 'cancelled') j.ctrl.abort();
    if (j.lock) { j.lock.release().catch(() => {}); j.lock = null; }
    j.group = [];
    renderDl();
  }

  // Computers and Android: three photos are fetched at a time and saved with a small pause in between
  async function saveAll(j) {
    const { signal } = j.ctrl;
    let turn = Promise.resolve();
    const runner = async () => {
      while (!signal.aborted && j.next < j.files.length) {
        const f = j.files[j.next++];
        try {
          const blob = fileBytes(f) > BIG_FILE ? null : await fetchFile(f, signal);
          turn = turn.then(() => {
            if (signal.aborted) return;
            if (blob) saveFile(blob, f.name); else saveDirect(f);
            return wait(300, signal);
          });
          await turn;
        } catch (_) {
          if (!signal.aborted) j.failed.push(f);
        }
        if (signal.aborted) return;
        j.done++;
        renderJob();
      }
    };
    await Promise.all([runner(), runner(), runner()]);
    if (!signal.aborted) stopJob('done');
  }

  // iPhone and iPad: get the next group ready, then wait for a tap (Safari only opens the share sheet after a tap)
  async function nextGroup(j) {
    const { signal } = j.ctrl;
    j.state = 'busy'; j.group = []; j.shared = false;
    renderJob();
    const plan = [];
    let bytes = 0;
    while (j.next < j.files.length && plan.length < GROUP && (!plan.length || bytes + fileBytes(j.files[j.next]) <= GROUP_BYTES)) {
      bytes += fileBytes(j.files[j.next]);
      plan.push(j.files[j.next++]);
    }
    if (!plan.length) { stopJob('done'); return; }
    const got = await Promise.all(plan.map(async (f) => {
      if (fileBytes(f) > BIG_FILE) { saveDirect(f); return null; }
      try { return new File([await fetchFile(f, signal)], f.name, { type: f.mimeType }); }
      catch (_) { if (!signal.aborted) j.failed.push(f); return null; }
    }));
    if (signal.aborted) return;
    j.group = got.filter(Boolean);
    j.done += plan.length - j.group.length;
    if (!j.group.length) { nextGroup(j); return; }
    j.state = 'ready';
    renderJob();
  }
  async function shareGroup() {
    const j = job, group = j.group;
    const finished = () => { if (job === j && j.group === group && j.state === 'ready') { j.done += group.length; nextGroup(j); } };
    j.shared = true;                                       // some iPhones never report back, so "Next" is offered too
    setTimeout(renderJob, 1500);
    try {
      if (!navigator.canShare({ files: group })) throw new Error('type');
      await navigator.share({ files: group });
      finished();
    } catch (e) {
      if (e && e.name === 'AbortError') return;             // closed the sheet: the button is still there
      group.forEach((f) => saveFile(f, f.name));            // a kind of file the sheet doesn't take: normal downloads
      finished();
    }
  }

  $('btnDownloadAll').addEventListener('click', openDownload);
  $('btnSendDl').addEventListener('click', () => { $('sendModal').hidden = true; openDownload(); if (!inApp) startJob(chosen('favs')); });
  $('btnDlFavs').addEventListener('click', () => startJob(chosen('favs')));
  $('btnDlAll').addEventListener('click', () => startJob(chosen('all')));
  $('btnDlSave').addEventListener('click', shareGroup);
  $('btnDlNext').addEventListener('click', () => { job.done += job.group.length; nextGroup(job); });
  $('btnDlCancel').addEventListener('click', () => stopJob('cancelled'));
  $('btnDlAgain').addEventListener('click', () => { const again = job.failed; job = null; startJob(again); });
  $('dlVideos').addEventListener('change', renderDl);
  $('btnCloseDl').addEventListener('click', closeDownload);
  $('dlModal').addEventListener('click', (e) => { if (e.target.id === 'dlModal' && !working()) closeDownload(); });   // a stray tap must not stop a download

  // ---------- "Send my picks" popup ----------
  const pickedNames = () => items.filter((f) => favs.has(f.id)).map((f) => f.name);
  function fillSendModal() {
    const names = pickedNames();
    $('sendInfo').textContent = names.length ? t('send.some', { n: names.length }) : t('send.none');
    $('sendText').value = names.join('\n');
    renderSendContacts(names);
    $('btnSendDl').hidden = !(canDownload() && names.length);
    $('btnKeepPicks').hidden = !(pickId && names.length);
  }
  $('btnKeepPicks').addEventListener('click', () => copyPicksLink($('btnKeepPicks'), 'send.keep', 'send.keepDone'));
  $('btnSend').addEventListener('click', () => {
    fillSendModal();
    $('sendModal').hidden = false;
  });
  $('btnCloseSend').addEventListener('click', () => ($('sendModal').hidden = true));
  $('sendModal').addEventListener('click', (e) => { if (e.target.id === 'sendModal') $('sendModal').hidden = true; });
  $('btnCopyList').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    const ok = await copyText($('sendText').value);
    b.textContent = t(ok ? 'send.copied' : 'send.ctrlc');
    setTimeout(() => (b.textContent = t('send.copy')), 2000);
  });
  $('btnDownloadList').addEventListener('click', () => {
    const blob = new Blob([$('sendText').value], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'my-picks.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // ============================================================
  //  LIGHTBOX (the big viewer)
  // ============================================================
  const lb = $('lightbox');
  const stage = $('lbStage');

  // Themes: the photo itself grows from the page into the viewer, and shrinks back (where the browser can do that)
  const tileImg = (i) => document.querySelector('.tile[data-i="' + i + '"] img');
  function morph(from, change, to) {
    const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!theme || !from || calm || !document.startViewTransition) { change(); return; }
    from.style.viewTransitionName = 'photo';
    let el = null;
    document.startViewTransition(() => {
      from.style.viewTransitionName = '';
      change();
      el = to();
      if (el) el.style.viewTransitionName = 'photo';
    }).finished.finally(() => { if (el) el.style.viewTransitionName = ''; });
  }

  function openLightbox(i) {
    if (theme && !lbOpen) morph(tileImg(i), () => openViewer(i), () => stage.querySelector('.lb-frame'));
    else openViewer(i);
  }
  function openViewer(i) {
    if (!lbOpen) {
      lbOpen = true;
      history.pushState({ lb: 1 }, '');          // so the phone's Back button closes the viewer
      document.body.classList.add('noscroll');
      lb.hidden = false;
    }
    showAt(i);
  }

  function closeLightbox(fromPopState) {
    if (!lbOpen) return;
    const back = showFavsOnly ? null : tileImg(current);
    morph(back && stage.querySelector('.lb-frame'), () => closeViewer(fromPopState), () => {
      back.scrollIntoView({ block: 'nearest' });
      return back;
    });
  }
  function closeViewer(fromPopState) {
    if (!lbOpen) return;
    lbOpen = false;
    lb.hidden = true;
    stage.innerHTML = '';
    document.body.classList.remove('noscroll');
    if (!fromPopState && history.state && history.state.lb) history.back();
    if (showFavsOnly) renderGrid(); else syncTileHearts();
  }

  function syncTileHearts() {
    document.querySelectorAll('.tile').forEach((li) => {
      const f = visible[Number(li.dataset.i)];
      const btn = li.querySelector('.fav');
      if (f && btn) btn.classList.toggle('on', favs.has(f.id));
    });
  }

  function showAt(i) {
    if (i < 0 || i >= visible.length) return;
    current = i;
    const f = visible[i];
    stage.innerHTML = '';

    if (isVideo(f)) {
      const frame = document.createElement('iframe');
      frame.src = 'https://drive.google.com/file/d/' + f.id + '/preview';
      frame.allow = 'autoplay; fullscreen';
      frame.allowFullscreen = true;
      stage.appendChild(frame);
    } else {
      const spin = document.createElement('div'); spin.className = 'spinner';
      const img = document.createElement('img');
      img.alt = f.name; img.draggable = false;
      img.style.opacity = '0';
      img.addEventListener('load', () => { img.style.opacity = '1'; spin.remove(); });
      img.addEventListener('error', () => {
        if (!img.dataset.retry) { img.dataset.retry = '1'; img.src = fallbackThumb(f, 2000); }
        else spin.remove();
      });
      img.src = thumb(f, 2000);
      if (theme) {                                           // the small photo is there at once, then the sharp one comes into focus
        const box = document.createElement('div');
        box.className = 'lb-frame'; box.style.setProperty('--r', f.ratio);
        const low = document.createElement('img');
        low.className = 'low'; low.alt = ''; low.src = (tileImg(i) || {}).currentSrc || thumb(f, 480);
        box.append(low, img);
        stage.append(box);
      } else stage.append(spin, img);
    }

    renderLbCounter();
    if (G.code) {
      // Our own download link: the browser saves the file straight away. (Google's link opens the Drive app, which only shows the picture.)
      $('lbDownload').href = base() + '/file/' + encodeURIComponent(G.code) + '/' + encodeURIComponent(f.id) + '?dl=1';
      $('lbDownload').removeAttribute('target');
    } else {                                              // old long links and the maker's preview
      $('lbDownload').href = 'https://drive.google.com/uc?export=download&id=' + f.id;
      $('lbDownload').target = '_blank';
    }
    $('lbDownload').hidden = !G.P.allowDl;
    $('lbFav').classList.toggle('on', favs.has(f.id));
    $('lbPrev').hidden = i === 0;
    $('lbNext').hidden = i === visible.length - 1;

    // Load the next and previous photo quietly so flipping feels instant
    [i - 1, i + 1].forEach((n) => {
      const g = visible[n];
      if (g && !isVideo(g)) new Image().src = thumb(g, 2000);
    });
  }
  function renderLbCounter() {
    if (current >= 0) $('lbCounter').textContent = t('lb.counter', { i: current + 1, n: visible.length });
  }

  $('lbClose').addEventListener('click', () => closeLightbox(false));
  $('lbPrev').addEventListener('click', () => showAt(current - 1));
  $('lbNext').addEventListener('click', () => showAt(current + 1));
  $('lbFav').addEventListener('click', () => {
    const f = visible[current];
    if (!f) return;
    toggleFav(f.id);
    $('lbFav').classList.toggle('on', favs.has(f.id));
  });
  window.addEventListener('popstate', () => closeLightbox(true));

  // Keyboard: ← → to flip, Esc to close
  document.addEventListener('keydown', (e) => {
    if (!$('guide').hidden) { if (e.key === 'Escape') closeGuide(); return; }
    if (!lbOpen) return;
    if (e.key === 'Escape') closeLightbox(false);
    else if (e.key === 'ArrowLeft') showAt(current - 1);
    else if (e.key === 'ArrowRight') showAt(current + 1);
  });

  // Phone: swipe left/right to flip
  let touchX = null;
  stage.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (touchX === null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 50) showAt(current + (dx < 0 ? 1 : -1));
  });

  // When the language changes, redraw the texts the code made itself
  // Inside LINE/Instagram the file would never arrive, so show how to get out instead
  $('lbDownload').addEventListener('click', (e) => { if (inApp) { e.preventDefault(); openDownload(); } });

  function galleryRefresh() {
    renderMessage();
    if (!G) return;
    renderHeader();
    renderStatus();
    renderContactFooter();
    renderLbCounter();
    if (!$('sendModal').hidden) fillSendModal();
    if (!$('dlModal').hidden) renderDl();
    if (!$('guide').hidden) renderGuide();
    if (tipStep) showTip(tipStep);
  }

  // ============================================================
  //  GALLERY MAKER (admin) - needs your PIN
  // ============================================================
  function initAdmin() {
    $('setup').hidden = false;
    $('brand').textContent = cfg.DEFAULT_STUDIO_NAME || t('gallery');
    document.title = t('mk.title');
    $('keyWarning').hidden = hasWorker();

    // S = everything the admin has chosen so far
    const S = {
      pin: null, folderId: null, files: [], photos: [], code: null, saved: '',
      title: '', by: '', showTitle: true, showBy: true,
      layout: D.layout, cols: D.cols, colsPhone: D.colsPhone, gap: D.gap,
      bg: 'auto', dim: D.dim, blur: D.blur, allowDl: true, desc: '', themeOn: false, theme: THEMES[0],
    };
    let saving = false;
    let frameReady = false;
    let previewTimer = null;
    let mineItems = [];
    let info = null;                                   // function that gives the "found N photos" text
    const errs = { pin: null, form: null, save: null, mine: null };   // functions that give the error text

    // ---------- error texts (kept as functions so they follow the language) ----------
    function errText(e) {
      if (e.reason === 'badPin') return () => t('pin.bad');
      if (e.reason === 'tooManyAttempts') return () => t('pin.locked');
      if (e.reason === 'pinNotSet') return () => t('pin.notset');
      if (e.reason === 'kvMissing') return () => t('err.kv');
      const p = errPrefix(e);
      return () => t(p + '.h') + '. ' + t(p + '.t');
    }
    function renderErrs() {
      [['pin', 'pinError'], ['form', 'setupError'], ['save', 'saveMsg'], ['mine', 'mineError']].forEach(([k, id]) => {
        const el = $(id), f = errs[k];
        el.hidden = !f;
        if (f) el.textContent = f();
      });
    }
    function renderInfo() {
      $('loadInfo').hidden = !info;
      if (info) $('loadInfo').textContent = info();
    }

    // ---------- talk to the Worker's admin door ----------
    async function admin(action, data) {
      try {
        return await callWorker(base() + '/admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.assign({ pin: S.pin, action }, data)),
        });
      } catch (e) {
        if (e.reason === 'badPin' && S.pin && action !== 'login') { logout(); errs.pin = errText(e); renderErrs(); }   // PIN was changed
        throw e;
      }
    }

    // ---------- sign in / out ----------
    function showPin() {
      $('pinBox').hidden = false; $('makerBox').hidden = true;
      $('inPin').value = '';
      renderErrs();
    }
    function showMaker() {
      $('pinBox').hidden = true; $('makerBox').hidden = false;
      errs.pin = null; renderErrs();
      update();
    }
    async function login(pin, quiet) {
      if (!hasWorker() || !pin) return false;
      S.pin = pin;
      $('btnLogin').disabled = true;
      try {
        await admin('login');
      } catch (e) {
        S.pin = null;
        if (!quiet) { errs.pin = errText(e); renderErrs(); }
        return false;
      } finally {
        $('btnLogin').disabled = false;
      }
      try { sessionStorage.setItem('pin', pin); } catch (_) {}   // remembered only until this tab is closed
      showMaker();
      return true;
    }
    function logout() {
      S.pin = null;
      try { sessionStorage.removeItem('pin'); } catch (_) {}
      resetForm();
      hideMine();
      showPin();
    }
    $('btnLogin').addEventListener('click', () => login($('inPin').value.trim(), false));
    $('inPin').addEventListener('keydown', (e) => { if (e.key === 'Enter') login($('inPin').value.trim(), false); });
    $('btnLogout').addEventListener('click', logout);

    // ---------- what the gallery will look like (the settings that get saved) ----------
    function settingsFromS() {
      return {
        f: S.folderId, t: S.title.trim(), by: S.by.trim(), d: S.desc.trim(),
        st: S.showTitle, sa: S.showBy, dl: S.allowDl,
        l: S.layout, c: S.cols, m: S.colsPhone, g: S.gap,
        bg: S.bg, dim: S.dim, bl: S.blur, th: S.themeOn ? S.theme : '',
      };
    }

    function syncInputs() {
      $('inTitle').value = S.title; $('inBy').value = S.by; $('inDesc').value = S.desc;
      $('inShowTitle').checked = S.showTitle; $('inShowBy').checked = S.showBy; $('inDl').checked = S.allowDl;
      $('inC').value = S.cols; $('inM').value = S.colsPhone; $('inG').value = S.gap;
      $('inDim').value = S.dim; $('inBl').value = S.blur;
      $('inThemeOn').checked = S.themeOn; $('inTheme').value = S.theme;
    }

    function resetForm() {
      Object.assign(S, {
        folderId: null, files: [], photos: [], code: null, saved: '',
        title: '', by: cfg.DEFAULT_STUDIO_NAME || '', showTitle: true, showBy: true,
        layout: D.layout, cols: D.cols, colsPhone: D.colsPhone, gap: D.gap,
        bg: 'auto', dim: D.dim, blur: D.blur, allowDl: true, desc: '', themeOn: false, theme: THEMES[0],
      });
      $('inFolder').value = '';
      $('options').hidden = true; $('previewBox').hidden = true; $('linksBox').hidden = true;
      errs.form = null; errs.save = null; info = null;
      syncInputs(); renderErrs(); renderInfo();
    }

    // ---------- refresh labels, buttons and the preview after any change ----------
    function update() {
      $('vC').textContent = S.cols;
      $('vM').textContent = S.colsPhone;
      $('vG').textContent = S.gap + ' px';
      $('vDim').textContent = S.dim + '%';
      $('vBl').textContent = S.blur + ' px';
      $('inTitle').disabled = !S.showTitle;
      $('inBy').disabled = !S.showBy;
      $('layoutHint').textContent = t('hint.' + S.layout);
      $('bgHint').textContent = t(S.themeOn ? 'mk.bgHintTheme' : 'mk.bgHint', { n: S.photos.length });
      $('options').classList.toggle('themed', S.themeOn);    // style.css hides the choices a theme makes by itself
      $('themePick').hidden = !S.themeOn;
      setText($('themeAbout'), { beach: 'mk.themeBeach', robin: 'mk.themeRobin', echo: 'mk.themeEcho' }[S.theme] || 'mk.themeEthereal');
      $('rowC').hidden = S.layout === 'oneup';
      $('rowM').hidden = S.layout === 'oneup';
      document.querySelectorAll('#segLayout button').forEach((b) => b.classList.toggle('on', b.dataset.l === S.layout));
      document.querySelectorAll('#bgPicker button').forEach((b) => b.classList.toggle('on', b.dataset.bg === S.bg));

      // The save button: "Save & get link" -> "Save changes" -> "Saved ✓"
      const dirty = !!S.folderId && JSON.stringify(settingsFromS()) !== S.saved;
      const btn = $('btnSave');
      if (saving) { btn.textContent = t('mk.saving'); btn.disabled = true; }
      else if (!S.code) { btn.textContent = t('mk.save'); btn.disabled = !S.folderId; }
      else if (dirty) { btn.textContent = t('mk.saveChanges'); btn.disabled = false; }
      else { btn.textContent = t('mk.saved'); btn.disabled = true; }
      $('unsavedMsg').hidden = !(S.code && dirty && !saving);

      // Send the new look to the preview a moment after the last change
      clearTimeout(previewTimer);
      previewTimer = setTimeout(() => sendPreview(false), 120);
    }

    // ---------- live preview (the gallery in a frame) ----------
    function sendPreview(withFiles) {
      const frame = $('previewFrame');
      if (!frameReady || !frame.contentWindow || !S.folderId) return;
      const msg = {
        type: 'gallery-preview', settings: settingsFromS(),
        device: $('frameWrap').classList.contains('phone') ? 'phone' : 'desktop', code: S.code,
      };
      if (withFiles) msg.files = S.files;
      frame.contentWindow.postMessage(msg, location.origin);
    }
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data || e.data.type !== 'preview-ready') return;
      frameReady = true;
      sendPreview(true);
    });

    document.querySelectorAll('#segDevice button').forEach((b) =>
      b.addEventListener('click', () => {
        document.querySelectorAll('#segDevice button').forEach((x) => x.classList.toggle('on', x === b));
        $('frameWrap').classList.toggle('phone', b.dataset.dev === 'phone');
        sendPreview(false);
      }));

    // ---------- connect each control to S ----------
    const bind = (id, key, kind) => {
      $(id).addEventListener(kind === 'check' ? 'change' : 'input', (e) => {
        S[key] = kind === 'num' ? parseInt(e.target.value, 10)
               : kind === 'check' ? e.target.checked
               : e.target.value;
        update();
      });
    };
    bind('inTitle', 'title');   bind('inBy', 'by');   bind('inDesc', 'desc');
    bind('inShowTitle', 'showTitle', 'check'); bind('inShowBy', 'showBy', 'check'); bind('inDl', 'allowDl', 'check');
    bind('inC', 'cols', 'num'); bind('inM', 'colsPhone', 'num'); bind('inG', 'gap', 'num');
    bind('inDim', 'dim', 'num'); bind('inBl', 'blur', 'num');
    bind('inThemeOn', 'themeOn', 'check'); bind('inTheme', 'theme');

    document.querySelectorAll('#segLayout button').forEach((b) =>
      b.addEventListener('click', () => { S.layout = b.dataset.l; update(); }));

    // ---------- background picker: every photo in the folder ----------
    function renderBgPicker() {
      const box = $('bgPicker');
      box.innerHTML = '';
      const add = (value, label, src) => {
        const b = document.createElement('button');
        b.type = 'button'; b.dataset.bg = value; b.title = label;
        if (src) {
          const img = document.createElement('img');
          img.src = src; img.alt = label; img.loading = 'lazy'; img.decoding = 'async';
          b.appendChild(img);
        } else {
          b.dataset.i18n = value === 'auto' ? 'bg.auto' : 'bg.none';
          b.textContent = t(b.dataset.i18n);
        }
        b.addEventListener('click', () => { S.bg = value; update(); });
        box.appendChild(b);
      };
      add('auto', '');
      add('none', '');
      S.photos.forEach((f) => add(f.id, f.name, thumb(f, 160)));    // no limit: all photos
    }

    // ---------- load a Drive folder ----------
    async function loadFolder(keep) {
      const id = extractFolderId($('inFolder').value);
      errs.form = null;
      if (!id) { errs.form = () => t('mk.badLink'); renderErrs(); return false; }

      const btn = $('btnLoad');
      btn.disabled = true; btn.textContent = t('mk.loading');
      let files;
      try {
        const r = await admin('folder', { folder: id });
        if (!Array.isArray(r.files)) throw notWorker();
        files = r.files;
      } catch (e) {
        errs.form = errText(e); renderErrs();
        return false;
      } finally {
        btn.disabled = false; btn.textContent = t('mk.load');
      }
      if (!files.length) { errs.form = () => t('mk.empty'); renderErrs(); return false; }

      S.folderId = id; S.files = files; S.photos = files.filter((f) => !isVideo(f));
      if (!keep) { S.bg = 'auto'; S.code = null; S.saved = ''; $('linksBox').hidden = true; errs.save = null; }
      info = () => {
        const v = S.files.length - S.photos.length;
        const p = photosText(S.photos.length);
        return v ? t('mk.found.v', { p, v: videosText(v) }) : t('mk.found', { p });
      };
      renderErrs(); renderInfo();
      renderBgPicker();
      $('options').hidden = false;
      $('previewBox').hidden = false;
      const frame = $('previewFrame');
      if (!frame.getAttribute('src')) frame.src = location.pathname + '?preview=1';   // it says "ready" when loaded
      else sendPreview(true);
      update();
      return true;
    }
    $('btnLoad').addEventListener('click', () => loadFolder(false));
    $('inFolder').addEventListener('keydown', (e) => { if (e.key === 'Enter') loadFolder(false); });
    $('inFolder').addEventListener('paste', () => setTimeout(() => loadFolder(false), 50));

    // ---------- save, and show the links ----------
    function showLinks() {
      // "?openExternalBrowser=1" makes LINE open the link in Chrome/Safari instead of its own browser
      const share = base() + '/g/' + S.code + '?openExternalBrowser=1';
      $('outLink').value = share;
      $('btnOpenLink').href = share;
      $('outDirect').value = location.origin + location.pathname + '?id=' + S.code + '&openExternalBrowser=1';
      $('linksBox').hidden = false;
    }
    async function save() {
      if (!S.folderId || saving) return;
      saving = true; errs.save = null; renderErrs(); update();
      const settings = settingsFromS();
      try {
        const r = await admin('save', { code: S.code || undefined, settings, siteUrl: location.origin + location.pathname });
        S.code = r.code; S.saved = JSON.stringify(settings);
        showLinks();
        if (settings.th && r.th !== settings.th) errs.save = () => t('mk.themeOld');   // the Worker is older than this page
      } catch (e) {
        const f = errText(e);
        errs.save = () => t('mk.saveFail') + ' ' + f();
      } finally {
        saving = false; renderErrs(); update();
      }
    }
    $('btnSave').addEventListener('click', save);

    const wireCopy = (btnId, inputId, key) => {
      $(btnId).addEventListener('click', async (e) => {
        const b = e.currentTarget;
        const ok = await copyText($(inputId).value);
        b.textContent = t(ok ? 'res.copied' : 'res.ctrlc');
        setTimeout(() => (b.textContent = t(key)), 2000);
      });
    };
    wireCopy('btnCopyLink', 'outLink', 'res.copy');
    wireCopy('btnCopyDirect', 'outDirect', 'res.copy');
    $('outLink').addEventListener('focus', (e) => e.target.select());
    $('outDirect').addEventListener('focus', (e) => e.target.select());

    // ---------- My galleries ----------
    function hideMine() { $('mineBox').hidden = true; $('formBox').hidden = false; errs.mine = null; renderErrs(); }
    async function showMine() {
      $('mineBox').hidden = false; $('formBox').hidden = true;
      errs.mine = null; renderErrs();
      try {
        mineItems = (await admin('list')).items || [];
      } catch (e) {
        errs.mine = errText(e); renderErrs();
        return;
      }
      renderMine();
    }
    function renderMine() {
      const list = $('mineList');
      list.innerHTML = '';
      $('mineEmpty').hidden = mineItems.length > 0;
      const locale = L.get() === 'th' ? 'th-TH' : 'en-GB';
      mineItems.forEach((g) => {
        const li = document.createElement('li');
        const ti = document.createElement('div'); ti.className = 'm-title'; ti.textContent = g.t || t('mine.untitled');
        const su = document.createElement('div'); su.className = 'm-sub';
        su.textContent = [g.by, g.ts ? new Date(g.ts).toLocaleDateString(locale) : ''].filter(Boolean).join(' · ');
        const row = document.createElement('div'); row.className = 'row tight';
        const mk = (key, cls, fn) => {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'btn small ' + cls; b.textContent = t(key);
          b.addEventListener('click', () => fn(b));
          row.appendChild(b);
        };
        mk('mine.edit', 'primary', () => editGallery(g.code));
        mk('mine.copy', '', async (b) => {
          const ok = await copyText(base() + '/g/' + g.code + '?openExternalBrowser=1');
          b.textContent = t(ok ? 'res.copied' : 'res.ctrlc');
          setTimeout(() => (b.textContent = t('mine.copy')), 2000);
        });
        mk('mine.del', 'ghost', () => deleteGallery(g.code));
        li.append(ti, su, row);
        list.appendChild(li);
      });
    }
    async function editGallery(c) {
      errs.mine = null;
      let s;
      try { s = (await admin('get', { code: c })).settings; }
      catch (e) { errs.mine = errText(e); renderErrs(); return; }
      resetForm();
      Object.assign(S, {
        title: s.t || '', by: s.by || '', desc: s.d || '', showTitle: s.st !== false, showBy: s.sa !== false, allowDl: s.dl !== false,
        layout: LAYOUTS.includes(s.l) ? s.l : D.layout, cols: clamp(s.c, D.cols, 1, 8), colsPhone: clamp(s.m, D.colsPhone, 1, 4), gap: clamp(s.g, D.gap, 0, 24),
        bg: s.bg || 'auto', dim: clamp(s.dim, D.dim, 0, 90), blur: clamp(s.bl, D.blur, 0, 20),
        themeOn: THEMES.includes(s.th), theme: THEMES.includes(s.th) ? s.th : THEMES[0],
      });
      $('inFolder').value = 'https://drive.google.com/drive/folders/' + s.f;
      syncInputs();
      hideMine();
      if (!(await loadFolder(true))) return;
      S.code = c; S.saved = JSON.stringify(settingsFromS());
      showLinks(); update();
    }
    async function deleteGallery(c) {
      if (!window.confirm(t('mine.confirm'))) return;
      try { await admin('delete', { code: c }); }
      catch (e) { errs.mine = errText(e); renderErrs(); return; }
      if (S.code === c) resetForm();
      showMine();
    }
    $('btnMine').addEventListener('click', showMine);
    $('btnNew').addEventListener('click', () => { resetForm(); hideMine(); });

    // When the language changes, redraw the texts the code made itself
    adminRefresh = () => {
      document.title = t('mk.title');
      renderErrs(); renderInfo(); renderMine(); update();
      if (!$('options').hidden) {
        document.querySelectorAll('#bgPicker button[data-i18n]').forEach((b) => { b.textContent = t(b.dataset.i18n); });
      }
    };

    // ---------- start ----------
    resetForm();
    showPin();
    if (hasWorker()) {
      let saved = null;
      try { saved = sessionStorage.getItem('pin'); } catch (_) {}
      if (saved) login(saved, true);                 // still signed in from earlier in this tab
    }
  }

  // ============================================================
  //  CUSTOMER GUIDE  (the ? button) and the 3 first-visit tips
  //  Every text is in lang.js, under "g." and "tip.".
  // ============================================================
  const chip = (svg, cls) => '<span class="g-chip ' + (cls || '') + '">' + svg + '</span>';
  const CHIPS = () => ({                                     // small copies of the real buttons, shown inside the sentences
    heart: chip($('btnFavFilter').querySelector('svg').outerHTML),
    dl: chip($('btnDownloadAll').querySelector('svg').outerHTML),                                     // the small icon in the photo viewer
    down: chip($('btnDownloadAll').querySelector('svg').outerHTML + '&nbsp;' + t('dlBtn'), 'blue'),   // the big button with text
    send: chip($('btnSend').querySelector('svg').outerHTML),
    where: t(theme ? 'g.where.bottom' : 'g.where.top'),
  });

  // Only what this customer can really use, for the device they are holding
  function guideTopics() {
    const dl = G.P.allowDl;
    const phone = apple || isAndroid;
    const get = useShare ? 'g.get.ios' : 'g.get';
    const out = canLeave ? ['g.out.1', 'g.out.2', inLine ? 'g.out.3line' : 'g.out.3'] : ['g.out.old1', 'g.out.old2', 'g.out.old3'];
    return [
      inApp && { id: 'out', steps: out, action: canLeave ? 'outside' : 'copy' },
      { id: 'pick', steps: ['g.pick.1', 'g.pick.2'] },
      { id: 'send', steps: ['g.send.1', 'g.send.2', 'g.send.3'] },
      dl && { id: 'one', steps: isIos ? ['g.one.1', 'g.one.2ios', 'g.one.3ios'] : ['g.one.1', 'g.one.2'] },
      canDownload() && { id: 'favs', steps: ['g.pick.1', 'g.favs.1', get], after: true },
      !$('btnDownloadAll').hidden && (canDownload() || isPreview) && {
        id: 'all', steps: ['g.all.1', get, 'g.all.2'], after: true, note: phone ? 'g.all.phone' : '', action: phone ? 'copy' : '',
      },
      G.code && { id: 'move', steps: ['g.move.1', 'g.move.2', 'g.move.3'] },
    ].filter(Boolean);
  }

  let guideOpenId = '';                                      // which question is unfolded
  let guideBack = null;                                      // where the keyboard focus returns to
  function renderGuide() {
    const chips = CHIPS();
    const box = $('guideList');
    box.innerHTML = '';
    guideTopics().forEach((g) => {
      const d = document.createElement('details');
      d.open = g.id === guideOpenId;
      d.innerHTML = '<summary>' + t('g.' + g.id) + '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></summary>'
        + '<div class="g-body">' + (g.note ? '<p>' + t(g.note) + '</p>' : '')
        + '<ol>' + g.steps.map((k) => '<li>' + t(k, chips) + '</li>').join('') + '</ol>'
        + (g.after ? '<p>' + whereText() + '</p>' : '') + '</div>';
      d.addEventListener('toggle', () => {
        if (!d.open || !d.isConnected) return;               // an old copy (after a language switch) must not fold the new one
        guideOpenId = g.id;
        box.querySelectorAll('details').forEach((o) => { if (o !== d) o.open = false; });
      });
      if (g.action) {
        const b = document.createElement(g.action === 'outside' ? 'a' : 'button');
        b.className = 'btn' + (g.id === 'out' ? ' primary' : '');
        if (g.action === 'outside') {
          b.textContent = t(isIos && !inLine ? 'inapp.openSafari' : 'inapp.open');
          b.href = outsideLink();
        } else {
          b.type = 'button'; b.textContent = t('inapp.copy');
          b.addEventListener('click', () => copyPicksLink(b, 'inapp.copy', 'inapp.copied'));
        }
        d.querySelector('.g-body').appendChild(b);
      }
      box.appendChild(d);
    });
  }
  function openGuide(id) {
    if (!G) return;
    endTips();
    guideOpenId = id || guideTopics()[0].id;
    guideBack = document.activeElement;
    renderGuide();
    $('guide').hidden = false;
    document.body.classList.add('noscroll');
    $('btnGuideClose').focus();
  }
  function closeGuide() {
    $('guide').hidden = true;
    if (!lbOpen) document.body.classList.remove('noscroll');
    if (guideBack && guideBack.focus) guideBack.focus();
  }
  $('btnHelp').addEventListener('click', () => openGuide());
  $('btnDlHelp').addEventListener('click', () => { closeDownload(); openGuide('all'); });
  $('btnGuideClose').addEventListener('click', closeGuide);
  $('guide').addEventListener('click', (e) => { if (e.target.id === 'guide') closeGuide(); });

  // ---------- First visit: three short tips ----------
  //  1 = tap hearts,  2 = download (page goes dark, the button stays bright),  3 = send your picks (same)
  const tipSteps = () => ($('btnDownloadAll').hidden ? [1, 3] : [1, 2, 3]);
  const tipTarget = () => (tipStep === 2 ? $('btnDownloadAll') : tipStep === 3 ? $('btnSend') : null);
  function startTips() {
    if (inApp || isPreview) return;                          // inside LINE/Instagram the "open in browser" message comes first
    try { if (localStorage.getItem('tips-seen') === '1') return; } catch (_) { return; }
    showTip(favs.size ? tipSteps()[1] : 1);
  }
  function showTip(n) {
    const steps = tipSteps();
    if (!steps.includes(n)) n = 3;
    tipStep = n;
    document.body.dataset.tip = n;                           // style.css draws the ring around the right button
    $('tipText').innerHTML = t('tip.' + n, CHIPS());
    $('tipCount').textContent = (steps.indexOf(n) + 1) + '/' + steps.length;
    $('btnTipNext').textContent = t(n === 3 ? 'tip.done' : 'tip.next');
    $('btnTipSkip').hidden = n === 3;
    $('tips').hidden = false;
    shadeAround();
  }
  // The dark layer has a hole exactly where the button is. The button itself can really be tapped through it
  function shadeAround() {
    const el = tipTarget();
    $('tipShade').hidden = !el;
    if (!el) return;
    const b = el.getBoundingClientRect(), W = innerWidth, H = innerHeight + 200, g = 7;      // 200: phone browsers hide their address bar
    const x = b.left - g, y = b.top - g, w = b.width + g * 2, h = b.height + g * 2, r = h / 2;
    $('tipShade').style.clipPath = `path(evenodd, "M0 0H${W}V${H}H0Z M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z")`;
  }
  function endTips() {
    if (!tipStep) return;
    tipStep = 0;
    delete document.body.dataset.tip;
    $('tips').hidden = $('tipShade').hidden = true;
    try { localStorage.setItem('tips-seen', '1'); } catch (_) {}
  }
  const nextTip = () => { if (tipStep === 3) endTips(); else showTip(tipStep + 1); };
  $('btnTipNext').addEventListener('click', nextTip);
  $('tipShade').addEventListener('click', nextTip);
  $('btnTipSkip').addEventListener('click', endTips);
  $('btnDownloadAll').addEventListener('click', endTips);    // they found it
  $('btnSend').addEventListener('click', endTips);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') endTips(); });
  window.addEventListener('resize', shadeAround);
  $('topbar').addEventListener('animationend', shadeAround);

  // ============================================================
  //  START
  // ============================================================
  L.onChange(() => { galleryRefresh(); adminRefresh(); });
  // Last safety net: an unexpected error while the gallery is still on "Loading" gets shown on screen
  window.addEventListener('error', (ev) => {
    if (statusState === 'loading' && !msgPrefix) showMessage('err.render', (ev.message || 'error') + (ev.lineno ? ' (line ' + ev.lineno + ')' : ''));
  });
  window.addEventListener('unhandledrejection', (ev) => {
    if (statusState === 'loading' && !msgPrefix) showMessage('err.render', String((ev.reason && ev.reason.message) || ev.reason || 'error'));
  });

  if (code || rawId || legacyFolder || isPreview) initGallery(); else initAdmin();
})();
