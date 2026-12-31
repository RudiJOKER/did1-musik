package com.did1musik.app;

import android.Manifest;
import android.content.Intent;
import android.webkit.WebView;
import androidx.core.content.ContextCompat;
import android.content.ComponentName;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.Nullable;
import androidx.core.app.ActivityCompat;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.session.MediaController;
import androidx.media3.session.SessionToken;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.common.util.concurrent.MoreExecutors;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Capacitor bridge between the WebView UI and BackgroundAudioService.
 * The WebView sends the queue (direct audio URLs + metadata); ExoPlayer
 * in the MediaSessionService does the actual background playback and
 * Android shows the lock-screen / notification player for the session.
 * Playback state (including lock-screen next/previous/pause) is pushed
 * back to JavaScript as "stateChanged" events.
 */
@CapacitorPlugin(name = "BackgroundAudio")
public class BackgroundAudioPlugin extends Plugin {

  private final Handler main = new Handler(Looper.getMainLooper());
  private final List<Runnable> pending = new ArrayList<>();
  private MediaController controller;
  private boolean connecting;
  private volatile boolean youTubeKeepAliveActive = false; public static volatile boolean youTubePlayingForPip = false;

  private interface ControllerAction { void run(MediaController c); }

  private final Player.Listener listener = new Player.Listener() {
    @Override public void onIsPlayingChanged(boolean isPlaying) { emit(null); }
    @Override public void onPlaybackStateChanged(int state) { emit(null); }
    @Override public void onMediaItemTransition(@Nullable MediaItem item, int reason) { emit(null); }
    @Override public void onPositionDiscontinuity(Player.PositionInfo oldPos,
        Player.PositionInfo newPos, int reason) { emit(null); }
    @Override public void onPlayerError(PlaybackException error) {
      emit(error.getMessage());
    }
  };

  private void withController(ControllerAction action) {
    main.post(() -> {
      if (controller != null) { action.run(controller); return; }
      pending.add(() -> action.run(controller));
      if (connecting) return;
      connecting = true;
      SessionToken token = new SessionToken(getContext(),
          new ComponentName(getContext(), BackgroundAudioService.class));
      ListenableFuture<MediaController> future =
          new MediaController.Builder(getContext(), token).buildAsync();
      future.addListener(() -> main.post(() -> {
        connecting = false;
        try {
          controller = future.get();
          controller.addListener(listener);
        } catch (Exception e) {
          pending.clear();
          return;
        }
        List<Runnable> queued = new ArrayList<>(pending);
        pending.clear();
        for (Runnable r : queued) r.run();
      }), MoreExecutors.directExecutor());
    });
  }

  private JSObject state(MediaController c) {
    JSObject s = new JSObject();
    MediaItem item = c.getCurrentMediaItem();
    s.put("playing", c.isPlaying());
    s.put("playWhenReady", c.getPlayWhenReady());
    s.put("position", c.getCurrentPosition() / 1000.0);
    long duration = c.getDuration();
    s.put("duration", duration == C.TIME_UNSET ? 0 : duration / 1000.0);
    s.put("index", c.getCurrentMediaItemIndex());
    s.put("mediaId", item == null ? "" : item.mediaId);
    s.put("playbackState", c.getPlaybackState());
    s.put("ended", c.getPlaybackState() == Player.STATE_ENDED);
    return s;
  }

  private void emit(String error) {
    if (controller == null) return;
    JSObject s = state(controller);
    if (error != null) s.put("error", error);
    notifyListeners("stateChanged", s);
  }

  private void requestNotificationPermission() {
    if (Build.VERSION.SDK_INT >= 33 && getActivity() != null
        && ActivityCompat.checkSelfPermission(getContext(),
            Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
      ActivityCompat.requestPermissions(getActivity(),
          new String[] { Manifest.permission.POST_NOTIFICATIONS }, 1001);
    }
  }

  @PluginMethod
  public void startYouTubeKeepAlive(PluginCall call) {
    youTubeKeepAliveActive = true; youTubePlayingForPip = true; updatePipParams();
    requestNotificationPermission();
    try { getBridge().getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false); } catch (Exception ignored) {}
    Intent intent = new Intent(getContext(), YouTubeKeepAliveService.class);
    intent.putExtra(YouTubeKeepAliveService.EXTRA_TITLE, call.getString("title", "did1 musik"));
    intent.putExtra(YouTubeKeepAliveService.EXTRA_ARTIST, call.getString("artist", "YouTube"));
    ContextCompat.startForegroundService(getContext(), intent);
    call.resolve();
  }

  @PluginMethod
  public void stopYouTubeKeepAlive(PluginCall call) {
    youTubeKeepAliveActive = false; youTubePlayingForPip = false; updatePipParams();
    getContext().stopService(new Intent(getContext(), YouTubeKeepAliveService.class));
    call.resolve();
  }

  @Override
  public void handleOnPause() {
    super.handleOnPause();
    if (!youTubeKeepAliveActive) return;
    // YouTube plays inside the WebView iframe, so unlike direct audio it
    // cannot be handed to ExoPlayer. Keep the WebView (and its timers /
    // watchdog) running while the foreground service holds the process.
    try {
      final WebView webView = getBridge().getWebView();
      webView.post(() -> { webView.onResume(); webView.resumeTimers(); });
    } catch (Exception ignored) {}
  }

  
  @PluginMethod
  public void enterPictureInPicture(PluginCall call) { try { if (getActivity() != null && Build.VERSION.SDK_INT >= 26 && !getActivity().isInPictureInPictureMode()) getActivity().enterPictureInPictureMode(pipParams(true)); call.resolve(); } catch (Exception e) { call.reject(e.getMessage()); } } public static android.app.PictureInPictureParams pipParams(boolean autoEnter) { android.app.PictureInPictureParams.Builder builder = new android.app.PictureInPictureParams.Builder(); builder.setAspectRatio(new android.util.Rational(16, 9)); if (Build.VERSION.SDK_INT >= 31) builder.setAutoEnterEnabled(autoEnter); return builder.build(); } private void updatePipParams() { try { if (getActivity() != null && Build.VERSION.SDK_INT >= 26) getActivity().setPictureInPictureParams(pipParams(youTubePlayingForPip)); } catch (Exception ignored) {} } @PluginMethod public void playQueue(PluginCall call) {
    JSArray items = call.getArray("items");
    if (items == null || items.length() == 0) { call.reject("items is required"); return; }
    List<MediaItem> mediaItems = new ArrayList<>();
    try {
      for (int i = 0; i < items.length(); i++) {
        JSONObject o = items.getJSONObject(i);
        MediaMetadata.Builder meta = new MediaMetadata.Builder()
            .setTitle(o.optString("title", "Did1 Musik"))
            .setArtist(o.optString("artist", ""))
            .setAlbumTitle(o.optString("album", "Did1 Musik"));
        String artwork = o.optString("artwork", "");
        if (artwork.startsWith("http")) meta.setArtworkUri(Uri.parse(artwork));
        mediaItems.add(new MediaItem.Builder()
            .setMediaId(o.optString("id", String.valueOf(i)))
            .setUri(o.getString("url"))
            .setMediaMetadata(meta.build())
            .build());
      }
    } catch (JSONException e) {
      call.reject("invalid items: " + e.getMessage());
      return;
    }
    int index = Math.max(0, Math.min(call.getInt("index", 0), mediaItems.size() - 1));
    long positionMs = (long) (call.getDouble("position", 0.0) * 1000);
    int repeatMode = call.getInt("repeatMode", Player.REPEAT_MODE_OFF);
    boolean shuffle = call.getBoolean("shuffle", false);
    boolean autoplay = call.getBoolean("autoplay", true);
    requestNotificationPermission();
    withController(c -> {
      c.setMediaItems(mediaItems, index, positionMs);
      c.setRepeatMode(repeatMode);
      c.setShuffleModeEnabled(shuffle);
      c.prepare();
      if (autoplay) c.play();
      call.resolve(state(c));
    });
  }

  @PluginMethod public void pause(PluginCall call) {
    withController(c -> { c.pause(); call.resolve(state(c)); });
  }

  @PluginMethod public void resume(PluginCall call) {
    requestNotificationPermission();
    withController(c -> { c.play(); call.resolve(state(c)); });
  }

  @PluginMethod public void seek(PluginCall call) {
    long positionMs = (long) (call.getDouble("position", 0.0) * 1000);
    withController(c -> { c.seekTo(positionMs); call.resolve(state(c)); });
  }

  @PluginMethod public void next(PluginCall call) {
    withController(c -> { if (c.hasNextMediaItem()) c.seekToNextMediaItem(); call.resolve(state(c)); });
  }

  @PluginMethod public void previous(PluginCall call) {
    withController(c -> { c.seekToPreviousMediaItem(); call.resolve(state(c)); });
  }

  @PluginMethod public void stop(PluginCall call) {
    withController(c -> { c.stop(); c.clearMediaItems(); call.resolve(state(c)); });
  }

  @PluginMethod public void setRepeatMode(PluginCall call) {
    int mode = call.getInt("mode", Player.REPEAT_MODE_OFF);
    withController(c -> { c.setRepeatMode(mode); call.resolve(state(c)); });
  }

  @PluginMethod public void setShuffle(PluginCall call) {
    boolean enabled = call.getBoolean("enabled", false);
    withController(c -> { c.setShuffleModeEnabled(enabled); call.resolve(state(c)); });
  }

  @PluginMethod public void setVolume(PluginCall call) {
    float volume = call.getFloat("volume", 1f);
    withController(c -> { c.setVolume(Math.max(0f, Math.min(1f, volume))); call.resolve(state(c)); });
  }

  @PluginMethod public void getState(PluginCall call) {
    withController(c -> call.resolve(state(c)));
  }

  @Override
  protected void handleOnDestroy() {
    youTubeKeepAliveActive = false; youTubePlayingForPip = false; updatePipParams();
    try { getContext().stopService(new Intent(getContext(), YouTubeKeepAliveService.class)); } catch (Exception ignored) {}
    if (controller != null) {
      controller.removeListener(listener);
      MediaController.releaseFuture(
          com.google.common.util.concurrent.Futures.immediateFuture(controller));
      controller = null;
    }
    super.handleOnDestroy();
  }
}
