/* Did1 Musik background audio bridge (injected into the Android build).
 *
 * When the WebView <audio> element starts a direct-audio track, playback
 * is handed to the native Media3 ExoPlayer in BackgroundAudioService
 * (MediaSessionService), which keeps playing in the background and shows
 * the lock-screen / notification player. The <audio> element stays as a
 * muted shadow so the existing UI (progress, lyrics timing, icons)
 * keeps working, and native state changes (lock-screen play/pause/
 * next/previous, track transitions while backgrounded) are synced back
 * into the UI. On the web / without the plugin this file does nothing.
 */
(function () {
  'use strict';
  var cap = window.Capacitor;
  if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return;
  var plugin = cap.Plugins && cap.Plugins.BackgroundAudio;
  var audio = document.getElementById('audio') || document.querySelector('audio');
  if (!plugin || !audio) return;

  var active = false;       // native ExoPlayer owns playback
  var nativeId = null;      // queue index (as string) loaded natively
  var syncing = false;      // applying native state to the UI; don't echo back
  var suppressPause = false;
  var lastRepeat = null;
  var lastShuffle = null;

  function trackUrl(t, isCurrent) {
    if (isCurrent && (audio.currentSrc || audio.src)) return audio.currentSrc || audio.src;
    return (t && (t.full || t.preview)) || '';
  }
  function artwork(t) {
    var art = t && (t.cover || t.artwork || t.img || t.image);
    if (!art && navigator.mediaSession && navigator.mediaSession.metadata
        && navigator.mediaSession.metadata.artwork
        && navigator.mediaSession.metadata.artwork.length) {
      art = navigator.mediaSession.metadata.artwork[0].src;
    }
    return art || '';
  }
  function repeatMode() {
    // Media3 Player: REPEAT_MODE_OFF=0, REPEAT_MODE_ONE=1, REPEAT_MODE_ALL=2
    if (window.repeatMode === 'one') return 1;
    if (window.repeatMode === 'all') return 2;
    return 0;
  }
  function setIcon(playing) {
    window.isPlaying = playing;
    if (typeof window.setPlayIcon === 'function') {
      try { window.setPlayIcon(playing); } catch (e) {}
    }
    if (navigator.mediaSession) {
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
    }
  }

  function startQueue() {
    var q = Array.isArray(window.queue) ? window.queue : [];
    var qi = typeof window.qi === 'number' ? window.qi : 0;
    var items = [];
    var startIndex = -1;
    q.forEach(function (t, i) {
      var url = trackUrl(t, i === qi);
      if (!url) return;
      if (i === qi) startIndex = items.length;
      items.push({
        id: String(i),
        url: url,
        title: (t && t.title) || 'Did1 Musik',
        artist: (t && t.artist) || '',
        album: (t && t.album) || 'Did1 Musik',
        artwork: artwork(t)
      });
    });
    if (startIndex < 0) { // no queue context: play just the current stream
      var meta = navigator.mediaSession && navigator.mediaSession.metadata;
      items = [{
        id: String(qi), url: audio.currentSrc || audio.src,
        title: (meta && meta.title) || 'Did1 Musik',
        artist: (meta && meta.artist) || '',
        album: (meta && meta.album) || 'Did1 Musik',
        artwork: artwork(window.cur)
      }];
      startIndex = 0;
    }
    active = true;
    nativeId = String(qi);
    lastRepeat = repeatMode();
    lastShuffle = !!window.shuffleOn;
    audio.muted = true; // shadow only; ExoPlayer is audible
    plugin.playQueue({
      items: items, index: startIndex,
      position: audio.currentTime || 0,
      repeatMode: lastRepeat, shuffle: lastShuffle, autoplay: true
    }).catch(function () { // native failed: fall back to WebView audio
      active = false; nativeId = null; audio.muted = false;
    });
  }

  function seekShadow(position) {
    if (typeof position !== 'number' || !isFinite(position)) return;
    if (audio.duration && position < audio.duration
        && Math.abs((audio.currentTime || 0) - position) > 2) {
      syncing = true;
      try { audio.currentTime = position; } catch (e) {}
      setTimeout(function () { syncing = false; }, 300);
    }
  }

  function onNativeState(s) {
    if (!s || !active) return;
    if (s.error) { active = false; nativeId = null; audio.muted = false; return; }
    if (s.mediaId) nativeId = String(s.mediaId);
    var qiNative = parseInt(s.mediaId, 10);
    var q = Array.isArray(window.queue) ? window.queue : [];
    if (!isNaN(qiNative) && qiNative !== window.qi && q[qiNative]
        && typeof window.playAt === 'function') {
      // Lock-screen next/previous, or the queue advanced in background:
      // point the UI at the track ExoPlayer is already playing.
      syncing = true;
      try { window.playAt(qiNative); } catch (e) {}
      audio.muted = true;
      if (window.ytPlayer && window.ytPlayer.pauseVideo) {
        try { window.ytPlayer.pauseVideo(); } catch (e) {}
      }
      setTimeout(function () { syncing = false; seekShadow(s.position); }, 600);
    }
    if (s.ended) { setIcon(false); return; }
    if (s.playWhenReady || s.playing) {
      setIcon(true);
      audio.muted = true;
      if (audio.paused && !syncing) {
        syncing = true;
        var p = audio.play();
        if (p && p.catch) p.catch(function () {});
        setTimeout(function () { syncing = false; }, 400);
      }
      seekShadow(s.position);
    } else {
      setIcon(false);
      if (!audio.paused) {
        suppressPause = true;
        audio.pause();
        setTimeout(function () { suppressPause = false; }, 300);
      }
    }
  }

  audio.addEventListener('play', function () {
    if (syncing) return;
    if (!(audio.currentSrc || audio.src)) return;
    audio.muted = true;
    if (active && nativeId === String(window.qi)) {
      plugin.resume();
      plugin.seek({ position: audio.currentTime || 0 });
    } else {
      startQueue();
    }
  });
  audio.addEventListener('pause', function () {
    if (!active || syncing || suppressPause) return;
    plugin.pause();
  });
  audio.addEventListener('seeking', function () {
    if (!active || syncing) return;
    plugin.seek({ position: audio.currentTime || 0 });
  });
  audio.addEventListener('volumechange', function () {
    if (!active) return;
    plugin.setVolume({ volume: audio.volume });
  });

  if (plugin.addListener) plugin.addListener('stateChanged', onNativeState);

  // Poll while active: keeps progress/shadow in sync after backgrounding,
  // forwards repeat/shuffle toggles, and stops the muted shadow just
  // before it would fire 'ended' (ExoPlayer owns track transitions).
  setInterval(function () {
    if (!active) return;
    if (audio.duration && !audio.paused
        && audio.currentTime > audio.duration - 0.4) {
      suppressPause = true;
      audio.pause();
      setTimeout(function () { suppressPause = false; }, 500);
    }
    var r = repeatMode();
    if (r !== lastRepeat) { lastRepeat = r; plugin.setRepeatMode({ mode: r }); }
    var sh = !!window.shuffleOn;
    if (sh !== lastShuffle) { lastShuffle = sh; plugin.setShuffle({ enabled: sh }); }
    plugin.getState().then(onNativeState).catch(function () {});
  }, 1000);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && !active && window.engine === 'audio' && audio && !audio.paused) { startQueue(); } if (!document.hidden && active) {
      plugin.getState().then(onNativeState).catch(function () {});
    }
  });

  // YouTube plays in an iframe inside the WebView, so it cannot be handed
  // to the native ExoPlayer like direct audio. Instead, while a YouTube
  // track is playing, run a native foreground service (wake/wifi locks +
  // notification) and keep the WebView resumed, so playback continues in
  // the background / with the screen off. The page's own background
  // watchdog then keeps resuming the iframe if it pauses while hidden.
  var ytKeepAliveOn = false;
  var ytKeepAliveKey = '';
  function syncYouTubeKeepAlive() {
    if (!plugin.startYouTubeKeepAlive || !plugin.stopYouTubeKeepAlive) return;
    var bgEnabled = true;
    try { if (window.backgroundPlayEnabled) bgEnabled = !!window.backgroundPlayEnabled(); } catch (e) {}
    var playing = bgEnabled && window.engine === 'yt' && !!window.currentId &&
      (window.ytState === 1 || window.ytState === 3 || !!window.ytWantPlay);
    if (playing) {
      var track = null;
      try { track = (window.queue && window.queue[window.qi]) || null; } catch (e) {}
      var title = (track && track.title) || document.title || 'did1 musik';
      var artist = (track && track.artist) || 'YouTube';
      var key = String(window.currentId) + '|' + title;
      if (!ytKeepAliveOn || key !== ytKeepAliveKey) {
        ytKeepAliveOn = true;
        ytKeepAliveKey = key;
        plugin.startYouTubeKeepAlive({ title: title, artist: artist }).catch(function () {});
      }
      if (document.hidden && window.ytState === 2 && window.ytPlayer && window.ytPlayer.playVideo) {
        try { window.ytPlayer.playVideo(); } catch (e) {}
      }
    } else if (ytKeepAliveOn) {
      ytKeepAliveOn = false;
      ytKeepAliveKey = '';
      plugin.stopYouTubeKeepAlive().catch(function () {});
    }
  }
  setInterval(syncYouTubeKeepAlive, 1000);
  document.addEventListener('visibilitychange', syncYouTubeKeepAlive);

  /* PiP fallback: when the app leaves the foreground while YouTube plays, Android shrinks it to a Picture-in-Picture window instead of hiding it, so the iframe is never paused. Only the video frame is shown in that window. */ try { var pipStyle = document.createElement('style'); pipStyle.textContent = "body.did1-pip{overflow:hidden!important;background:#000!important}body.did1-pip *{visibility:hidden!important}body.did1-pip iframe#ytFrame{visibility:visible!important;position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;z-index:2147483647!important;border:0!important}"; document.head.appendChild(pipStyle); } catch (e) {} window.did1EnterPip = function () { if (plugin.enterPictureInPicture) plugin.enterPictureInPicture().catch(function () {}); }; window.BackgroundAudioBridge = { plugin: plugin, isActive: function () { return active; } };
})();
