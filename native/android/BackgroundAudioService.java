package com.did1musik.app;

import android.content.Intent;
import androidx.annotation.Nullable;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.session.MediaSession;
import androidx.media3.session.MediaSessionService;

/**
 * Background audio engine for Did1 Musik.
 *
 * ExoPlayer (Media3) lives here, not in the WebView, so playback keeps
 * running with the screen off / app backgrounded. MediaSessionService
 * publishes the media session that Android renders as the lock-screen /
 * notification-shade player (artwork, title, artist, play-pause,
 * previous-next and seek), and it promotes this service to the
 * foreground with that notification while audio is playing.
 */
public class BackgroundAudioService extends MediaSessionService {

  private MediaSession mediaSession;

  @Override
  public void onCreate() {
    super.onCreate();
    ExoPlayer player = new ExoPlayer.Builder(this)
        .setAudioAttributes(
            new AudioAttributes.Builder()
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                .setUsage(C.USAGE_MEDIA)
                .build(),
            /* handleAudioFocus= */ true)
        .setHandleAudioBecomingNoisy(true)
        .setWakeMode(C.WAKE_MODE_NETWORK)
        .build();
    mediaSession = new MediaSession.Builder(this, player)
        .setId("did1-musik")
        .build();
  }

  @Nullable
  @Override
  public MediaSession onGetSession(MediaSession.ControllerInfo controllerInfo) {
    return mediaSession;
  }

  @Override
  public void onTaskRemoved(Intent rootIntent) {
    // Keep playing when the user swipes the app away while music is on;
    // stop (and drop the notification) once playback is paused/finished.
    if (mediaSession != null) {
      ExoPlayer player = (ExoPlayer) mediaSession.getPlayer();
      if (!player.getPlayWhenReady() || player.getMediaItemCount() == 0) {
        stopSelf();
      }
    }
    super.onTaskRemoved(rootIntent);
  }

  @Override
  public void onDestroy() {
    if (mediaSession != null) {
      mediaSession.getPlayer().release();
      mediaSession.release();
      mediaSession = null;
    }
    super.onDestroy();
  }
}
