package com.audix.audio;

import android.Manifest;
import android.content.ContentUris;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.PlaybackParams;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.database.Cursor;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.IOException;

@CapacitorPlugin(
    name = "AudixAudio",
    permissions = {
        @Permission(alias = "audio", strings = { Manifest.permission.READ_MEDIA_AUDIO }),
        @Permission(alias = "legacyAudio", strings = { Manifest.permission.READ_EXTERNAL_STORAGE })
    }
)
public class AudixAudioPlugin extends Plugin {
    private MediaPlayer player;
    private String currentUri = "";

    @PluginMethod
    public void listSongs(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33) {
            if (getPermissionState("audio") != PermissionState.GRANTED) {
                requestPermissionForAlias("audio", call, "audioPermissionCallback");
                return;
            }
        } else if (getPermissionState("legacyAudio") != PermissionState.GRANTED) {
            requestPermissionForAlias("legacyAudio", call, "audioPermissionCallback");
            return;
        }
        querySongs(call);
    }

    @PermissionCallback
    private void audioPermissionCallback(PluginCall call) {
        boolean granted = Build.VERSION.SDK_INT >= 33
            ? getPermissionState("audio") == PermissionState.GRANTED
            : getPermissionState("legacyAudio") == PermissionState.GRANTED;
        if (granted) querySongs(call);
        else call.reject("AUDIX needs audio permission to show music stored on your phone.");
    }

    private void querySongs(PluginCall call) {
        JSArray songs = new JSArray();
        String[] projection = {
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.DURATION
        };
        String selection = MediaStore.Audio.Media.IS_MUSIC + " != 0";
        String sortOrder = MediaStore.Audio.Media.TITLE + " COLLATE NOCASE ASC";

        try (Cursor cursor = getContext().getContentResolver().query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            projection, selection, null, sortOrder
        )) {
            if (cursor != null) {
                int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                int titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
                int artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
                int albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
                int durationCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);
                while (cursor.moveToNext()) {
                    long id = cursor.getLong(idCol);
                    Uri uri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id);
                    JSObject song = new JSObject();
                    song.put("id", id);
                    song.put("title", cursor.getString(titleCol));
                    song.put("artist", cursor.getString(artistCol));
                    song.put("album", cursor.getString(albumCol));
                    song.put("duration", cursor.getLong(durationCol));
                    song.put("uri", uri.toString());
                    songs.put(song);
                }
            }
            JSObject result = new JSObject();
            result.put("songs", songs);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Could not scan device music: " + error.getMessage(), error);
        }
    }

    @PluginMethod
    public void play(PluginCall call) {
        String uriString = call.getString("uri");
        if (uriString == null || uriString.isEmpty()) {
            call.reject("A music file URI is required.");
            return;
        }
        stopAndRelease();
        try {
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build());
            player.setDataSource(getContext(), Uri.parse(uriString));
            currentUri = uriString;
            player.setOnPreparedListener(mp -> {
                mp.start();
                JSObject result = new JSObject();
                result.put("playing", true);
                result.put("duration", mp.getDuration());
                call.resolve(result);
            });
            player.setOnCompletionListener(mp -> notifyListeners("playbackCompleted", new JSObject()));
            player.setOnErrorListener((mp, what, extra) -> {
                call.reject("Android could not play this audio file (error " + what + ").");
                stopAndRelease();
                return true;
            });
            player.prepareAsync();
        } catch (IOException | IllegalStateException error) {
            stopAndRelease();
            call.reject("Unable to open this music file: " + error.getMessage(), error);
        }
    }

    @PluginMethod
    public void pause(PluginCall call) {
        if (player != null && player.isPlaying()) player.pause();
        JSObject result = new JSObject();
        result.put("playing", false);
        call.resolve(result);
    }

    @PluginMethod
    public void resume(PluginCall call) {
        if (player == null) {
            call.reject("No track is loaded.");
            return;
        }
        try {
            player.start();
            JSObject result = new JSObject();
            result.put("playing", true);
            call.resolve(result);
        } catch (IllegalStateException error) {
            call.reject("Playback could not resume: " + error.getMessage(), error);
        }
    }

    @PluginMethod
    public void seek(PluginCall call) {
        if (player == null) {
            call.reject("No track is loaded.");
            return;
        }
        player.seekTo(Math.max(0, call.getInt("position", 0)));
        call.resolve();
    }

    @PluginMethod
    public void setSpeed(PluginCall call) {
        if (player == null) {
            call.reject("No track is loaded.");
            return;
        }
        Double value = call.getDouble("speed");
        float speed = value == null ? 1.0f : Math.max(0.25f, Math.min(4.0f, value.floatValue()));
        if (Build.VERSION.SDK_INT >= 23) {
            try {
                PlaybackParams params = player.getPlaybackParams();
                params.setSpeed(speed);
                player.setPlaybackParams(params);
                call.resolve();
            } catch (Exception error) {
                call.reject("Could not change playback speed: " + error.getMessage(), error);
            }
        } else {
            call.reject("Playback speed requires Android 6.0 or newer.");
        }
    }

    @PluginMethod
    public void getPlaybackState(PluginCall call) {
        JSObject result = new JSObject();
        result.put("uri", currentUri);
        result.put("playing", player != null && player.isPlaying());
        result.put("position", player != null ? player.getCurrentPosition() : 0);
        result.put("duration", player != null ? player.getDuration() : 0);
        call.resolve(result);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        stopAndRelease();
        call.resolve();
    }

    private void stopAndRelease() {
        if (player != null) {
            try { player.stop(); } catch (Exception ignored) {}
            try { player.release(); } catch (Exception ignored) {}
            player = null;
        }
        currentUri = "";
    }

    @Override
    protected void handleOnDestroy() {
        stopAndRelease();
        super.handleOnDestroy();
    }
}
