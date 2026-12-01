package es.pmusic.app;

import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.IBinder;
import android.os.PowerManager;

public class PMusicPlaybackService extends Service {
    private static volatile MediaSession sMediaSession;
    private PowerManager.WakeLock wakeLock;

    public static synchronized MediaSession.Token getOrCreateSessionToken(Context ctx) {
        if (sMediaSession == null) {
            MediaSession session = new MediaSession(ctx.getApplicationContext(), "pMusicMediaSession");
            session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
            session.setPlaybackState(
                    new PlaybackState.Builder()
                            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_STOP | PlaybackState.ACTION_SEEK_TO)
                            .setState(PlaybackState.STATE_PAUSED, 0L, 0.0f)
                            .build()
            );
            session.setMetadata(
                    new MediaMetadata.Builder()
                            .putString(MediaMetadata.METADATA_KEY_TITLE, "pMusic")
                            .putString(MediaMetadata.METADATA_KEY_ARTIST, "Listo para reproducir")
                            .putString(MediaMetadata.METADATA_KEY_ALBUM, "pMusic")
                            .build()
            );
            session.setActive(true);
            sMediaSession = session;
        }
        return sMediaSession.getSessionToken();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        getOrCreateSessionToken(this);
        PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "pMusic::MediaPlaybackWakeLock");
            wakeLock.setReferenceCounted(false);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (wakeLock != null && !wakeLock.isHeld()) {
            wakeLock.acquire(4 * 60 * 60 * 1000L);
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (wakeLock != null && wakeLock.isHeld()) {
            wakeLock.release();
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
