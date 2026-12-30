package com.did1musik.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;

/**
 * Foreground service that keeps the app process (and therefore the WebView
 * running the YouTube iframe player) alive while a YouTube track plays in
 * the background / with the screen off. Direct-audio tracks do not need
 * this: they are handed to the Media3 player in BackgroundAudioService.
 */
public class YouTubeKeepAliveService extends Service {
  public static final String EXTRA_TITLE = "title";
  public static final String EXTRA_ARTIST = "artist";
  private static final String CHANNEL_ID = "youtube_background";
  private static final int NOTIFICATION_ID = 2002;

  private PowerManager.WakeLock wakeLock;
  private WifiManager.WifiLock wifiLock;

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    String title = intent != null ? intent.getStringExtra(EXTRA_TITLE) : null;
    String artist = intent != null ? intent.getStringExtra(EXTRA_ARTIST) : null;
    if (title == null || title.isEmpty()) title = "did1 musik";
    if (artist == null || artist.isEmpty()) artist = "YouTube";

    createChannel();
    Notification notification = buildNotification(title, artist);
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      startForeground(NOTIFICATION_ID, notification,
          ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
    } else {
      startForeground(NOTIFICATION_ID, notification);
    }
    acquireLocks();
    return START_NOT_STICKY;
  }

  private void createChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
    NotificationManager manager = getSystemService(NotificationManager.class);
    if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) return;
    NotificationChannel channel = new NotificationChannel(
        CHANNEL_ID, "YouTube background playback", NotificationManager.IMPORTANCE_LOW);
    channel.setDescription("Keeps YouTube playback running in the background");
    channel.setShowBadge(false);
    manager.createNotificationChannel(channel);
  }

  private Notification buildNotification(String title, String artist) {
    Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
    PendingIntent contentIntent = null;
    if (launch != null) {
      launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
      int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
      }
      contentIntent = PendingIntent.getActivity(this, 0, launch, pendingFlags);
    }
    NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_media_play)
        .setContentTitle(title)
        .setContentText(artist)
        .setSubText("YouTube")
        .setOngoing(true)
        .setOnlyAlertOnce(true)
        .setCategory(NotificationCompat.CATEGORY_SERVICE)
        .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
        .setPriority(NotificationCompat.PRIORITY_LOW);
    if (contentIntent != null) builder.setContentIntent(contentIntent);
    return builder.build();
  }

  private void acquireLocks() {
    try {
      if (wakeLock == null) {
        PowerManager power = (PowerManager) getSystemService(POWER_SERVICE);
        if (power != null) {
          wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,
              "did1musik:youtube-background");
          wakeLock.setReferenceCounted(false);
        }
      }
      if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
    } catch (Exception ignored) {}
    try {
      if (wifiLock == null) {
        WifiManager wifi = (WifiManager) getApplicationContext()
            .getSystemService(WIFI_SERVICE);
        if (wifi != null) {
          wifiLock = wifi.createWifiLock(WifiManager.WIFI_MODE_FULL,
              "did1musik:youtube-background");
          wifiLock.setReferenceCounted(false);
        }
      }
      if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
    } catch (Exception ignored) {}
  }

  private void releaseLocks() {
    try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Exception ignored) {}
    try { if (wifiLock != null && wifiLock.isHeld()) wifiLock.release(); } catch (Exception ignored) {}
  }

  @Override
  public void onDestroy() {
    releaseLocks();
    super.onDestroy();
  }

  @Override
  public void onTaskRemoved(Intent rootIntent) {
    releaseLocks();
    stopSelf();
    super.onTaskRemoved(rootIntent);
  }
}
