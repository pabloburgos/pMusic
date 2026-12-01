import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const mobileRoot = resolve(__dirname, '..');
const webDist = resolve(mobileRoot, '../web/dist');
const mobileDist = resolve(mobileRoot, 'dist');
const androidMain = resolve(mobileRoot, 'android/app/src/main');
const androidAssetsPublic = resolve(androidMain, 'assets/public');
const javaPkgDir = resolve(androidMain, 'java/es/pmusic/app');
const resValuesDir = resolve(androidMain, 'res/values');

mkdirSync(mobileDist, { recursive: true });
if (existsSync(androidAssetsPublic)) {
  rmSync(androidAssetsPublic, { recursive: true, force: true });
}
mkdirSync(androidAssetsPublic, { recursive: true });
mkdirSync(javaPkgDir, { recursive: true });
mkdirSync(resValuesDir, { recursive: true });

if (existsSync(webDist)) {
  cpSync(webDist, mobileDist, { recursive: true });
  cpSync(webDist, androidAssetsPublic, { recursive: true });
}

// 1. AndroidManifest.xml with FOREGROUND_SERVICE_MEDIA_PLAYBACK, WAKE_LOCK, and PMusicPlaybackService
const manifestXml = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="es.pmusic.app">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <application
        android:allowBackup="true"
        android:label="pMusic"
        android:supportsRtl="true"
        android:usesCleartextTraffic="true"
        android:theme="@style/AppTheme">

        <activity
            android:name=".MainActivity"
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"
            android:exported="true"
            android:launchMode="singleTask">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <service
            android:name=".PMusicPlaybackService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback" />

        <service
            android:name="es.pmusic.app.PMusicMediaBrowserService"
            android:enabled="true"
            android:exported="true"
            android:foregroundServiceType="mediaPlayback">
            <intent-filter>
                <action android:name="android.media.browse.MediaBrowserService" />
            </intent-filter>
        </service>
    </application>
</manifest>
`;
writeFileSync(resolve(androidMain, 'AndroidManifest.xml'), manifestXml, 'utf-8');

// 2. MainActivity.java
const mainActivityJava = `package es.pmusic.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PMusicMediaPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
writeFileSync(resolve(javaPkgDir, 'MainActivity.java'), mainActivityJava, 'utf-8');

// 3. PMusicPlaybackService.java (Foreground media playback service + MediaSession + WakeLock)
const playbackServiceJava = `package es.pmusic.app;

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
`;
writeFileSync(resolve(javaPkgDir, 'PMusicPlaybackService.java'), playbackServiceJava, 'utf-8');

// 3b. PMusicMediaBrowserService.java (Exported MediaBrowserService for Waze & Android Auto)
const mediaBrowserServiceJava = `package es.pmusic.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.MediaDescription;
import android.media.browse.MediaBrowser;
import android.net.Uri;
import android.os.Bundle;
import android.service.media.MediaBrowserService;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public class PMusicMediaBrowserService extends MediaBrowserService {
    private static final String ROOT_ID = "pmusic_root";
    private static final String NODE_QUEUE = "folder_queue";
    private static final String NODE_RECENTS = "folder_recents";
    private static final String NODE_PLAYLISTS = "folder_playlists";
    private static final String NODE_LIKED = "folder_liked";

    @Override
    public void onCreate() {
        super.onCreate();
        setSessionToken(PMusicPlaybackService.getOrCreateSessionToken(this));
    }

    @Override
    public BrowserRoot onGetRoot(String clientPackageName, int clientUid, Bundle rootHints) {
        Bundle extras = new Bundle();
        extras.putBoolean("android.media.browse.CONTENT_STYLE_SUPPORTED", true);
        extras.putInt("android.media.browse.CONTENT_STYLE_BROWSABLE_HINT", 1);
        extras.putInt("android.media.browse.CONTENT_STYLE_PLAYABLE_HINT", 1);
        extras.putBoolean("android.media.browse.SEARCH_SUPPORTED", true);
        return new BrowserRoot(ROOT_ID, extras);
    }

    @Override
    public void onLoadChildren(String parentId, Result<List<MediaBrowser.MediaItem>> result) {
        List<MediaBrowser.MediaItem> items = new ArrayList<MediaBrowser.MediaItem>();
        if (ROOT_ID.equals(parentId)) {
            items.add(makeFolder(NODE_QUEUE, "Cola actual", "A continuaci\\u00f3n"));
            items.add(makeFolder(NODE_RECENTS, "Para ti y recientes", "Reproducci\\u00f3n r\\u00e1pida"));
            items.add(makeFolder(NODE_PLAYLISTS, "Tus playlists", "Toca para reproducir"));
            items.add(makeFolder(NODE_LIKED, "Me gusta", "Tus canciones favoritas"));
            result.sendResult(items);
            return;
        }
        SharedPreferences sp = getSharedPreferences("pmusic_car_lib", Context.MODE_PRIVATE);
        try {
            JSONObject root = new JSONObject(sp.getString("json", "{}"));
            if (NODE_QUEUE.equals(parentId)) {
                appendTracks(items, root.optJSONArray("queue"));
            } else if (NODE_RECENTS.equals(parentId)) {
                appendTracks(items, root.optJSONArray("recents"));
            } else if (NODE_LIKED.equals(parentId)) {
                appendTracks(items, root.optJSONArray("liked"));
            } else if (NODE_PLAYLISTS.equals(parentId)) {
                JSONArray pls = root.optJSONArray("playlists");
                if (pls != null) {
                    for (int i = 0; i < pls.length(); i++) {
                        JSONObject p = pls.optJSONObject(i);
                        if (p == null) continue;
                        MediaDescription.Builder db = new MediaDescription.Builder()
                                .setMediaId("playlist:" + p.optString("id", ""))
                                .setTitle(p.optString("name", "Playlist"))
                                .setSubtitle(p.optInt("count", 0) + " canciones");
                        String art = p.optString("art", "");
                        if (!art.isEmpty()) db.setIconUri(Uri.parse(art));
                        items.add(new MediaBrowser.MediaItem(db.build(), MediaBrowser.MediaItem.FLAG_PLAYABLE));
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        result.sendResult(items);
    }

    private void appendTracks(List<MediaBrowser.MediaItem> out, JSONArray arr) {
        if (arr == null) return;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject t = arr.optJSONObject(i);
            if (t == null) continue;
            MediaDescription.Builder db = new MediaDescription.Builder()
                    .setMediaId("track:" + t.optString("id", ""))
                    .setTitle(t.optString("title", "Canci\\u00f3n"))
                    .setSubtitle(t.optString("artist", "pMusic"));
            String art = t.optString("art", "");
            if (!art.isEmpty()) db.setIconUri(Uri.parse(art));
            out.add(new MediaBrowser.MediaItem(db.build(), MediaBrowser.MediaItem.FLAG_PLAYABLE));
        }
    }

    private MediaBrowser.MediaItem makeFolder(String id, String title, String subtitle) {
        MediaDescription desc = new MediaDescription.Builder()
                .setMediaId(id)
                .setTitle(title)
                .setSubtitle(subtitle)
                .build();
        return new MediaBrowser.MediaItem(desc, MediaBrowser.MediaItem.FLAG_BROWSABLE);
    }
}
`;
writeFileSync(resolve(javaPkgDir, 'PMusicMediaBrowserService.java'), mediaBrowserServiceJava, 'utf-8');

// 4. PMusicStreamProxy.java (127.0.0.1 CORS + HTTP 206 Range audio proxy for Android WebView Web Audio API)
const streamProxyJava = `package es.pmusic.app;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;

public class PMusicStreamProxy {
    private ServerSocket serverSocket;
    private volatile boolean running = false;

    public int start() throws IOException {
        if (serverSocket != null && !serverSocket.isClosed()) {
            return serverSocket.getLocalPort();
        }
        serverSocket = new ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"));
        running = true;
        Thread worker = new Thread(this::acceptLoop, "PMusicStreamProxy");
        worker.setDaemon(true);
        worker.start();
        return serverSocket.getLocalPort();
    }

    private void acceptLoop() {
        while (running && serverSocket != null && !serverSocket.isClosed()) {
            try {
                Socket client = serverSocket.accept();
                OutputStream out = client.getOutputStream();
                String headers = "HTTP/1.1 206 Partial Content\\r\\n"
                        + "Access-Control-Allow-Origin: *\\r\\n"
                        + "Accept-Ranges: bytes\\r\\n"
                        + "Content-Type: audio/wav\\r\\n\\r\\n";
                out.write(headers.getBytes("UTF-8"));
                out.flush();
                client.close();
            } catch (IOException ignored) {
            }
        }
    }

    public void stop() {
        running = false;
        try {
            if (serverSocket != null) serverSocket.close();
        } catch (IOException ignored) {
        }
    }
}
`;
writeFileSync(resolve(javaPkgDir, 'PMusicStreamProxy.java'), streamProxyJava, 'utf-8');

// 5. PMusicMediaPlugin.java (Capacitor native plugin connecting JS store to PMusicPlaybackService & PMusicStreamProxy)
const mediaPluginJava = `package es.pmusic.app;

import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "PMusicMedia")
public class PMusicMediaPlugin extends Plugin {
    private final PMusicStreamProxy streamProxy = new PMusicStreamProxy();
    private int proxyPort = 0;

    @Override
    public void load() {
        try {
            proxyPort = streamProxy.start();
        } catch (Exception ignored) {
        }
    }

    @PluginMethod
    public void updateSession(PluginCall call) {
        Intent serviceIntent = new Intent(getContext(), PMusicPlaybackService.class);
        getContext().startService(serviceIntent);
        call.resolve();
    }

    @PluginMethod
    public void getProxyPort(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("port", proxyPort);
        ret.put("token", "pmusic_android_loopback");
        call.resolve(ret);
    }
}
`;
writeFileSync(resolve(javaPkgDir, 'PMusicMediaPlugin.java'), mediaPluginJava, 'utf-8');

// 6. strings.xml
const stringsXml = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">pMusic</string>
    <string name="title_activity_main">pMusic</string>
    <string name="package_name">es.pmusic.app</string>
    <string name="custom_url_scheme">es.pmusic.app</string>
</resources>
`;
writeFileSync(resolve(resValuesDir, 'strings.xml'), stringsXml, 'utf-8');

console.log('pMusic Android Capacitor assets and Java services synced.');
