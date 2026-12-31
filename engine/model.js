/* Did1 Musik — model Auvalys (engine terpisah, desain tetap)
   Fitur ala Auvalys yang diterapkan tanpa mengubah tampilan:
   statistik dengar, lagu & artis teratas, poster lagu, timer tidur,
   kecepatan putar, tautan dengar bersama, unduh lagu saat ini. */
(function () {
  'use strict';
  var KEY = 'did1_auvalys_stats_v1';
  var stats = { totalSec: 0, totalPlays: 0, songs: {} };
  try { var saved = JSON.parse(localStorage.getItem(KEY) || 'null'); if (saved && saved.songs) stats = saved; } catch (e) {}
  var lastKey = '', sleepTimer = null, sleepUntil = 0;
  function save() { try { localStorage.setItem(KEY, JSON.stringify(stats)); } catch (e) {} }
  function audio() { return document.querySelector('audio'); }
  function nowPlaying() {
    var m = navigator.mediaSession && navigator.mediaSession.metadata;
    if (m && m.title) return { title: m.title, artist: m.artist || '', cover: (m.artwork && m.artwork.length) ? m.artwork[m.artwork.length - 1].src : '' };
    var el = document.querySelector('[aria-label="Pemutar mini"]');
    var t = el ? el.innerText.split('\n').filter(Boolean) : [];
    return { title: t[0] || '', artist: t[1] || '', cover: '' };
  }
  function fmt(sec) {
    sec = Math.round(sec || 0);
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    if (h) return h + ' jam ' + m + ' mnt';
    if (m) return m + ' mnt ' + s + ' dtk';
    return s + ' dtk';
  }
  function esc(s) { return String(s || '').replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  /* --- Statistik dengar (ala Auvalys) --- */
  setInterval(function () {
    var a = audio(); if (!a || a.paused || a.ended) return;
    var np = nowPlaying(); if (!np.title) return;
    var k = np.title + '|' + np.artist;
    if (!stats.songs[k]) stats.songs[k] = { title: np.title, artist: np.artist, plays: 0, sec: 0 };
    if (k !== lastKey) { lastKey = k; stats.songs[k].plays++; stats.totalPlays++; }
    stats.songs[k].sec++; stats.totalSec++;
    if (stats.totalSec % 5 === 0) save();
    var live = document.getElementById('auvalys-live');
    if (live) live.textContent = 'Total dengar: ' + fmt(stats.totalSec) + ' · ' + stats.totalPlays + ' kali putar';
  }, 1000);
  window.addEventListener('beforeunload', save);
  function topSongs() {
    return Object.keys(stats.songs).map(function (k) { return stats.songs[k]; })
      .sort(function (x, y) { return y.sec - x.sec; }).slice(0, 5);
  }
  function topArtist() {
    var by = {};
    Object.keys(stats.songs).forEach(function (k) { var s = stats.songs[k]; if (s.artist) by[s.artist] = (by[s.artist] || 0) + s.sec; });
    var best = '', bestSec = 0;
    Object.keys(by).forEach(function (a) { if (by[a] > bestSec) { best = a; bestSec = by[a]; } });
    return best;
  }
  /* --- Poster lagu (ala Auvalys poster maker) --- */
  function makePoster() {
    var np = nowPlaying();
    if (!np.title) { alert('Putar lagu dulu, lalu buat posternya.'); return; }
    var c = document.createElement('canvas'); c.width = 1080; c.height = 1350;
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 1080, 1350);
    g.addColorStop(0, '#c94f7c'); g.addColorStop(1, '#4a145a');
    x.fillStyle = g; x.fillRect(0, 0, 1080, 1350);
    function drawText() {
      x.fillStyle = '#fff'; x.textAlign = 'center';
      x.font = '700 64px system-ui, sans-serif';
      wrap(x, np.title, 540, 1020, 900, 76, 2);
      x.font = '400 44px system-ui, sans-serif'; x.globalAlpha = 0.85;
      x.fillText(np.artist || 'Did1 Musik', 540, 1180); x.globalAlpha = 1;
      x.font = '700 34px system-ui, sans-serif';
      x.fillText('♪ Did1 Musik', 540, 1280);
      c.toBlob(function (b) {
        var a = document.createElement('a');
        a.href = URL.createObjectURL(b);
        a.download = 'poster-' + np.title.replace(/[^\w]+/g, '-').toLowerCase() + '.png';
        a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
      }, 'image/png');
    }
    if (np.cover) {
      var img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = function () { x.save(); roundRect(x, 190, 150, 700, 700, 48); x.clip(); x.drawImage(img, 190, 150, 700, 700); x.restore(); drawText(); };
      img.onerror = drawText; img.src = np.cover;
    } else drawText();
  }
  function roundRect(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
  function wrap(x, text, cx, y, maxW, lh, maxLines) {
    var words = String(text).split(' '), line = '', lines = [];
    words.forEach(function (w) { if (x.measureText(line + ' ' + w).width > maxW && line) { lines.push(line); line = w; } else line = line ? line + ' ' + w : w; });
    if (line) lines.push(line);
    lines.slice(0, maxLines).forEach(function (l, i) { x.fillText(l, cx, y + i * lh); });
  }
  /* --- Timer tidur, kecepatan, unduh, dengar bersama --- */
  function setSleep(min) {
    if (sleepTimer) clearTimeout(sleepTimer);
    if (!min) { sleepUntil = 0; note('Timer tidur mati.'); return; }
    sleepUntil = Date.now() + min * 60000;
    sleepTimer = setTimeout(function () { var a = audio(); if (a) a.pause(); sleepUntil = 0; note('Timer tidur: musik dijeda. Selamat istirahat.'); }, min * 60000);
    note('Musik akan dijeda dalam ' + min + ' menit.');
  }
  function note(msg) { var n = document.getElementById('auvalys-note'); if (n) n.textContent = msg; }
  function downloadCurrent() {
    var a = audio(), np = nowPlaying();
    if (!a || !a.currentSrc) { alert('Putar lagu dulu, lalu unduh.'); return; }
    fetch(a.currentSrc).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) {
      var l = document.createElement('a'); l.href = URL.createObjectURL(b);
      l.download = ((np.title || 'lagu') + ' - ' + (np.artist || 'Did1 Musik')).replace(/[^\w \-]/g, '') + '.mp3';
      l.click(); setTimeout(function () { URL.revokeObjectURL(l.href); }, 4000);
      note('Unduhan dimulai: ' + np.title);
    }).catch(function () { window.open(a.currentSrc, '_blank'); note('Sumber lagu dibuka di tab baru untuk diunduh.'); });
  }
  function shareTogether() {
    var np = nowPlaying();
    if (!np.title) { alert('Putar lagu dulu, lalu bagikan tautannya.'); return; }
    var url = location.origin + location.pathname + '#dengar=' + encodeURIComponent(np.title + '|' + np.artist);
    if (navigator.share) { navigator.share({ title: np.title + ' — ' + np.artist, text: 'Dengar bareng di Did1 Musik', url: url }).catch(function () {}); }
    else if (navigator.clipboard) { navigator.clipboard.writeText(url).then(function () { note('Tautan dengar bersama disalin.'); }); }
    else prompt('Salin tautan dengar bersama:', url);
  }
  function searchFor(q) {
    var input = document.querySelector('input[type="search"], input[placeholder*="Cari lagu"]');
    if (!input) return false;
    input.focus(); input.value = q;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    return true;
  }
  /* --- Kartu di Profil (gaya mengikuti desain yang ada) --- */
  var btnStyle = 'border:0;border-radius:999px;padding:9px 16px;margin:4px 4px 4px 0;cursor:pointer;font:inherit;font-weight:600;background:rgba(201,79,124,.14);color:inherit';
  function cardHTML() {
    var tops = topSongs(), artist = topArtist();
    var list = tops.length ? tops.map(function (s, i) {
      return '<div style="display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-bottom:1px solid rgba(127,127,127,.15)"><span>' + (i + 1) + '. <b>' + esc(s.title) + '</b> · ' + esc(s.artist) + '</span><span style="opacity:.7;white-space:nowrap">' + s.plays + '× · ' + fmt(s.sec) + '</span></div>';
    }).join('') : '<p style="opacity:.7;margin:6px 0">Belum ada data. Putar lagu, statistikmu tercatat otomatis di perangkat ini.</p>';
    return '<h3 style="margin:0 0 4px;font-size:18px">Statistik &amp; Fitur Auvalys</h3>'
      + '<p id="auvalys-live" style="opacity:.75;margin:0 0 10px">Total dengar: ' + fmt(stats.totalSec) + ' · ' + stats.totalPlays + ' kali putar' + (artist ? ' · Artis teratas: ' + esc(artist) : '') + '</p>'
      + list
      + '<div style="margin-top:14px">'
      + '<button type="button" data-au="poster" style="' + btnStyle + '">Buat Poster Lagu</button>'
      + '<button type="button" data-au="share" style="' + btnStyle + '">Dengar Bersama</button>'
      + '<button type="button" data-au="download" style="' + btnStyle + '">Unduh Lagu Ini</button>'
      + (artist ? '<button type="button" data-au="mix" style="' + btnStyle + '">Mix Selera: ' + esc(artist) + '</button>' : '')
      + '</div>'
      + '<div style="margin-top:10px"><span style="opacity:.75;margin-right:6px">Timer tidur:</span>'
      + [15, 30, 60].map(function (m) { return '<button type="button" data-au="sleep" data-min="' + m + '" style="' + btnStyle + '">' + m + ' mnt</button>'; }).join('')
      + '<button type="button" data-au="sleep" data-min="0" style="' + btnStyle + '">Mati</button></div>'
      + '<div style="margin-top:6px"><span style="opacity:.75;margin-right:6px">Kecepatan:</span>'
      + [0.75, 1, 1.25, 1.5].map(function (r) { return '<button type="button" data-au="rate" data-rate="' + r + '" style="' + btnStyle + '">' + r + '×</button>'; }).join('')
      + '</div>'
      + '<p id="auvalys-note" style="opacity:.75;margin:10px 0 0;min-height:1em"></p>';
  }
  function ensureCard() {
    var main = document.querySelector('main'); if (!main) return;
    var onProfile = /Pengaturan/.test(main.innerText || '') && /Playlist Saya/.test(main.innerText || '');
    var card = document.getElementById('auvalys-card');
    if (!onProfile) { if (card) card.remove(); return; }
    if (card) return;
    card = document.createElement('section');
    card.id = 'auvalys-card';
    card.setAttribute('aria-label', 'Statistik dan fitur Auvalys');
    card.style.cssText = 'background:rgba(127,127,127,.08);border:1px solid rgba(127,127,127,.18);border-radius:20px;padding:20px;margin:20px;color:inherit';
    card.innerHTML = cardHTML();
    card.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-au]'); if (!b) return;
      var act = b.getAttribute('data-au');
      if (act === 'poster') makePoster();
      else if (act === 'share') shareTogether();
      else if (act === 'download') downloadCurrent();
      else if (act === 'sleep') setSleep(parseInt(b.getAttribute('data-min'), 10));
      else if (act === 'rate') { var a = audio(); if (a) { a.playbackRate = parseFloat(b.getAttribute('data-rate')); note('Kecepatan putar ' + b.getAttribute('data-rate') + '×'); } }
      else if (act === 'mix') searchFor(topArtist());
    });
    main.appendChild(card);
  }
  new MutationObserver(function () { ensureCard(); }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', ensureCard);
  /* Tautan dengar bersama: #dengar=Judul|Artis */
  if (location.hash.indexOf('#dengar=') === 0) {
    var q = decodeURIComponent(location.hash.slice(8)).replace('|', ' ');
    var tries = 0;
    var iv = setInterval(function () { if (searchFor(q) || ++tries > 20) clearInterval(iv); }, 500);
  }
  window.Did1Auvalys = { stats: function () { return stats; }, poster: makePoster, sleep: setSleep };
})();

/* --- Deezer menggantikan YouTube ---
   index.html (2 MB) tidak bisa diedit lewat web editor, jadi engine
   Deezer dimuat dari sini dan mengambil alih resolver/player lama:
   resolveYouTube -> resolveDeezer, playYouTubeCandidate -> playDeezer.
   Playlist/daftar lagu tetap sama; yang berubah sumber putarnya. */
(function () {
  var ready = new Promise(function (resolve) {
    var s = document.createElement('script');
    s.src = 'engine/deezer.js?v=1';
    s.onload = function () { resolve(true); };
    s.onerror = function () { resolve(false); };
    document.head.appendChild(s);
  });
  window.resolveYouTube = function (t) {
    return ready.then(function (ok) {
      return ok && window.resolveDeezer ? window.resolveDeezer(t) : [];
    });
  };
  window.playYouTubeCandidate = function (t, seq, autoplay) {
    ready.then(function (ok) {
      if (ok && window.playDeezer) window.playDeezer(t, seq, autoplay);
      else if (typeof fallbackToPreview === 'function') fallbackToPreview(t, seq);
    });
  };
  var origFallback = window.fallbackToPreview;
  if (typeof origFallback === 'function') {
    window.fallbackToPreview = function (t, seq, msg) {
      if (!msg) return origFallback(t, seq);
      var origToast = window.toast;
      window.toast = function () {
        window.toast = origToast;
        if (origToast) origToast(msg);
      };
      try { origFallback(t, seq); }
      finally { if (window.toast !== origToast) window.toast = origToast; }
    };
  }
})();

setTimeout(function () {
  if (window.resolveDeezer && typeof toast === 'function') {
    toast('Sumber putar: Deezer (pratinjau 30 detik).');
  }
}, 1800);
