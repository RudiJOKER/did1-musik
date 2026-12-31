/* Did1 Musik - Deezer playback engine (replaces YouTube).
   Playlists/track lists stay as they are; each track is resolved
   through the public Deezer API and played with the audio element.
   Deezer's public API only exposes a 30-second preview per track.
   No Deezer match -> the track's existing preview is the fallback. */
(function () {
  var cache = {};
  var seqNo = 0;
  function norm(s) {
    return String(s || "").toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\(.*?\)|\[.*?\]/g, " ")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }
  function cleanTitle(s) {
    return String(s || "")
      .replace(/\s*[-\u2013]\s*(official.*|lyric.*|audio|video|mv|hd|4k)$/i, "")
      .trim();
  }
  function deezerSearch(query) {
    return new Promise(function (resolve) {
      var cb = "__did1Deezer" + (++seqNo);
      var script = document.createElement("script");
      var done = false;
      function finish(data) {
        if (done) return;
        done = true;
        try { delete window[cb]; } catch (e) { window[cb] = undefined; }
        if (script.parentNode) script.parentNode.removeChild(script);
        resolve(data && data.data ? data.data : []);
      }
      window[cb] = finish;
      script.onerror = function () { finish(null); };
      script.src = "https://api.deezer.com/search?limit=15&output=jsonp&callback=" + cb + "&q=" + encodeURIComponent(query);
      document.head.appendChild(script);
      setTimeout(function () { finish(null); }, 9000);
    });
  }
  function score(t, dz) {
    if (!dz || !dz.preview) return -1;
    var title = norm(cleanTitle(t.title));
    var artist = norm(t.artist);
    var dTitle = norm(dz.title);
    var dArtist = norm(dz.artist && dz.artist.name);
    var s = 0;
    if (dTitle === title) s += 60;
    else if (dTitle.indexOf(title) >= 0 || title.indexOf(dTitle) >= 0) s += 35;
    if (dArtist === artist) s += 40;
    else if (dArtist && artist && (dArtist.indexOf(artist) >= 0 || artist.indexOf(dArtist) >= 0)) s += 25;
    var bad = /karaoke|tribute|cover version|instrumental|sped up|slowed|nightcore/;
    if (bad.test(dTitle + " " + dArtist) && !bad.test(title + " " + artist)) s -= 50;
    if (/\blive\b/.test(dTitle) && !/\blive\b/.test(title)) s -= 15;
    if (dz.duration && t.dur && Math.abs(dz.duration - t.dur) <= 3) s += 10;
    return s;
  }
  window.resolveDeezer = function (t) {
    if (!t || !t.title) return Promise.resolve([]);
    var key = norm(t.artist) + "|" + norm(cleanTitle(t.title));
    if (!cache[key]) {
      var query = (t.artist ? t.artist + " " : "") + cleanTitle(t.title);
      cache[key] = deezerSearch(query).then(function (results) {
        var best = null, bestScore = 0;
        results.forEach(function (dz) {
          var s = score(t, dz);
          if (s > bestScore) { bestScore = s; best = dz; }
        });
        return best && bestScore >= 50 ? [best] : [];
      }).catch(function () { return []; });
    }
    return cache[key];
  };
  window.playDeezer = function (t, seq, autoplay) {
    window.resolveDeezer(t).then(function (cands) {
      if (seq !== undefined && typeof loadSeq !== "undefined" && seq !== loadSeq) return;
      var dz = cands && cands[0];
      if (!dz || !dz.preview) {
        if (typeof fallbackToPreview === "function") fallbackToPreview(t, seq);
        return;
      }
      if (!t._previewOrig) t._previewOrig = t.preview;
      t.preview = dz.preview;
      t.deezerId = dz.id;
      t.deezerLink = dz.link;
      if (dz.album && dz.album.cover_xl && !t.cover) t.cover = dz.album.cover_xl;
      if (typeof fallbackToPreview === "function") {
        fallbackToPreview(t, seq, "Memutar dari Deezer (pratinjau 30 detik).");
      }
    });
  };
})();
