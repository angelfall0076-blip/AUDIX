
package com.audix.audio;

import android.Manifest;
import android.content.ContentUris;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.PlaybackParams;
import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.PresetReverb;
import android.media.audiofx.Visualizer;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.database.Cursor;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;

import java.io.IOException;

@CapacitorPlugin(
    name = "AudixAudio",
    permissions = {
        @Permission(alias = "audio", strings = { Manifest.permission.READ_MEDIA_AUDIO }),
        @Permission(alias = "legacyAudio", strings = { Manifest.permission.READ_EXTERNAL_STORAGE }),
        @Permission(alias = "visualizer", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class AudixAudioPlugin extends Plugin {

    private static final String TAG = "AudixAudioPlugin";

    // Full-spectrum FFT display: logarithmically spaced bands plus a dB scale
    // keep bass, mids, and treble usable at the same display resolution.
    private static final int FFT_DISPLAY_BANDS = 48;
    private static final double FFT_MIN_FREQUENCY_HZ = 40.0;
    private static final double FFT_DYNAMIC_RANGE_DB = 72.0;

    private MediaPlayer player;
    private String currentUri = "";
    private PluginCall pendingPlayCall;

    private Equalizer equalizer;
    private BassBoost bassBoost;
    private PresetReverb reverb;
    private Visualizer visualizer;

    private float currentSpeed = 1.0f;
    private float currentPitch = 1.0f;
    private float currentLeftVolume = 1.0f;
    private float currentRightVolume = 1.0f;

    // Token used to ignore callbacks from MediaPlayer instances that have been
    // replaced by a newer play() request.
    private int playbackToken = 0;
    private boolean playbackPrepared = false;

    // ---------------- MUSIC LIBRARY ----------------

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
        else call.reject("AUDIX needs audio permission to scan your music.");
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
            projection,
            selection,
            null,
            sortOrder
        )) {
            if (cursor != null) {
                int idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID);
                int titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE);
                int artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST);
                int albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM);
                int durationCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION);

                while (cursor.moveToNext()) {
                    long id = cursor.getLong(idCol);

                    Uri uri = ContentUris.withAppendedId(
                        MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                        id
                    );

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
            call.reject("Could not scan music: " + error.getMessage(), error);
        }
    }

    // ---------------- PLAY MUSIC ----------------

    @PluginMethod
    public void play(PluginCall call) {
        String uriString = call.getString("uri");

        if (uriString == null || uriString.isEmpty()) {
            call.reject("A music file URI is required.");
            return;
        }

        // Accept the current React settings up front so a track never starts
        // with stale native speed/pitch values from a previous request.
        Double speedValue = call.getDouble("speed");
        if (speedValue != null) {
            currentSpeed = Math.max(0.25f, Math.min(4.0f, speedValue.floatValue()));
        }

        Double pitchValue = call.getDouble("pitch");
        if (pitchValue != null) {
            currentPitch = Math.max(0.5f, Math.min(2.0f, pitchValue.floatValue()));
        }

        // Invalidate the previous player, reject any play() that never
        // completed, and release its native resources.
        stopAndRelease("Playback request was replaced by a new track.");
        pendingPlayCall = call;
        final int token = playbackToken;

        try {
            player = new MediaPlayer();
            player.setVolume(currentLeftVolume, currentRightVolume);

            player.setAudioAttributes(
                new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build()
            );

            player.setDataSource(getContext(), Uri.parse(uriString));
            currentUri = uriString;

            player.setOnPreparedListener(mp -> {
                if (mp != player || token != playbackToken) return;

                try {
                    playbackPrepared = true;

                    // Do not force-enable audio effects during normal playback;
                    // effects are lazily initialized and enabled only when requested.
                    if (currentSpeed != 1.0f || currentPitch != 1.0f) {
                        applyPlaybackParams();
                    }

                    mp.setVolume(currentLeftVolume, currentRightVolume);
                    mp.start();

                    JSObject result = new JSObject();
                    result.put("playing", true);
                    result.put("duration", mp.getDuration());

                    PluginCall playCall = pendingPlayCall;
                    pendingPlayCall = null;
                    if (playCall != null) {
                        playCall.resolve(result);
                    }

                } catch (Exception error) {
                    Log.e(TAG, "Playback initialization failed", error);
                    stopAndRelease(
                        "Playback initialization failed: " + error.getMessage()
                    );
                }
            });

            player.setOnCompletionListener(mp -> {
                if (mp != player || token != playbackToken) return;

                stopVisualizerInternal();

                JSObject result = new JSObject();
                result.put("uri", currentUri);
                notifyListeners("playbackCompleted", result);
            });

            player.setOnErrorListener((mp, what, extra) -> {
                if (mp != player || token != playbackToken) return true;

                String errorMessage =
                    "Playback error occurred (code " + what + "/" + extra + ").";

                Log.w(TAG, "MediaPlayer error: what=" + what + ", extra=" + extra);

                String failedUri = currentUri;

                // Rejects a pending play() with the same useful message.
                stopAndRelease(errorMessage);

                JSObject result = new JSObject();
                result.put("message", errorMessage);
                result.put("uri", failedUri);
                result.put("what", what);
                result.put("extra", extra);
                notifyListeners("playbackError", result);

                return true;
            });

            player.prepareAsync();

        } catch (IOException | IllegalStateException error) {
            Log.e(TAG, "Unable to open music", error);
            stopAndRelease("Unable to open music: " + error.getMessage());
        }
    }

    @PluginMethod
    public void pause(PluginCall call) {
        if (player == null) {
            JSObject result = new JSObject();
            result.put("playing", false);
            call.resolve(result);
            return;
        }

        if (!playbackPrepared) {
            call.reject("Playback is still preparing. Please wait a moment.");
            return;
        }

        try {
            if (player.isPlaying()) {
                player.pause();
            }

            JSObject result = new JSObject();
            result.put("playing", false);
            call.resolve(result);

        } catch (IllegalStateException error) {
            call.reject("Playback could not be paused: " + error.getMessage(), error);
        }
    }

    @PluginMethod
    public void resume(PluginCall call) {
        if (player == null) {
            call.reject("No track is loaded.");
            return;
        }

        if (!playbackPrepared) {
            call.reject("Playback is still preparing. Please wait a moment.");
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

        if (!playbackPrepared) {
            call.reject("Playback is still preparing. Please wait a moment.");
            return;
        }

        try {
            player.seekTo(Math.max(0, call.getInt("position", 0)));
            call.resolve();
        } catch (IllegalStateException error) {
            call.reject("Playback could not seek: " + error.getMessage(), error);
        }
    }

    // ---------------- PLAYBACK SPEED ----------------

    @PluginMethod
    public void setSpeed(PluginCall call) {
        if (player == null) {
            call.reject("No track is loaded.");
            return;
        }

        if (!playbackPrepared) {
            call.reject("Playback is still preparing. Please wait a moment.");
            return;
        }

        Double value = call.getDouble("speed");
        float nextSpeed = value == null
            ? 1.0f
            : Math.max(0.25f, Math.min(4.0f, value.floatValue()));

        if (Build.VERSION.SDK_INT < 23) {
            if (Math.abs(nextSpeed - 1.0f) < 0.0001f) {
                currentSpeed = 1.0f;
                call.resolve();
            } else {
                call.reject("Pitch and speed controls require Android 6.0 or newer.");
            }
            return;
        }

        if (Math.abs(nextSpeed - currentSpeed) < 0.0001f) {
            call.resolve();
            return;
        }

        float previousSpeed = currentSpeed;
        currentSpeed = nextSpeed;

        try {
            applyPlaybackParams();
            call.resolve();
        } catch (Exception error) {
            currentSpeed = previousSpeed;

            try {
                applyPlaybackParams();
            } catch (Exception rollbackError) {
                Log.w(TAG, "Could not restore previous playback speed", rollbackError);
            }

            call.reject("Could not update audio playback speed: " + error.getMessage(), error);
        }
    }

    // ---------------- INDEPENDENT PITCH ----------------

    @PluginMethod
    public void setPitch(PluginCall call) {
        if (player == null) {
            call.reject("No track is loaded.");
            return;
        }

        if (!playbackPrepared) {
            call.reject("Playback is still preparing. Please wait a moment.");
            return;
        }

        Double value = call.getDouble("pitch");
        float nextPitch = value == null
            ? 1.0f
            : Math.max(0.5f, Math.min(2.0f, value.floatValue()));

        if (Build.VERSION.SDK_INT < 23) {
            if (Math.abs(nextPitch - 1.0f) < 0.0001f) {
                currentPitch = 1.0f;
                call.resolve();
            } else {
                call.reject("Pitch and speed controls require Android 6.0 or newer.");
            }
            return;
        }

        if (Math.abs(nextPitch - currentPitch) < 0.0001f) {
            call.resolve();
            return;
        }

        float previousPitch = currentPitch;
        currentPitch = nextPitch;

        try {
            applyPlaybackParams();
            call.resolve();
        } catch (Exception error) {
            currentPitch = previousPitch;

            try {
                applyPlaybackParams();
            } catch (Exception rollbackError) {
                Log.w(TAG, "Could not restore previous playback pitch", rollbackError);
            }

            call.reject("Could not update audio playback pitch: " + error.getMessage(), error);
        }
    }

    private void applyPlaybackParams() {
        if (player == null || Build.VERSION.SDK_INT < 23) return;

        PlaybackParams params = player.getPlaybackParams();
        params.setSpeed(currentSpeed);
        params.setPitch(currentPitch);
        params.setAudioFallbackMode(PlaybackParams.AUDIO_FALLBACK_MODE_DEFAULT);
        player.setPlaybackParams(params);
    }

    // ---------------- AUDIO EFFECTS ----------------

    private int getValidSessionId() {
        if (player == null) return AudioManager.ERROR;
        int sessionId = player.getAudioSessionId();
        if (sessionId == AudioManager.ERROR || sessionId <= 0) {
            Log.w(TAG, "Invalid MediaPlayer audio session ID: " + sessionId);
            return AudioManager.ERROR;
        }
        return sessionId;
    }

    private boolean ensureEqualizer() {
        if (player == null) return false;

        if (equalizer != null) {
            try {
                if (equalizer.hasControl()) {
                    return true;
                }
                Log.w(TAG, "Equalizer lost control; recreating");
                equalizer.release();
            } catch (Exception error) {
                Log.w(TAG, "Equalizer state check failed; recreating", error);
            }
            equalizer = null;
        }

        int sessionId = getValidSessionId();
        if (sessionId == AudioManager.ERROR) return false;

        try {
            equalizer = new Equalizer(0, sessionId);
            if (!equalizer.hasControl()) {
                Log.w(TAG, "Equalizer created without control on session " + sessionId);
                equalizer.release();
                equalizer = null;
                return false;
            }
            return true;
        } catch (Exception error) {
            Log.w(TAG, "Equalizer unavailable on session " + sessionId, error);
            if (equalizer != null) {
                try {
                    equalizer.release();
                } catch (Exception ignored) {}
                equalizer = null;
            }
            return false;
        }
    }

    private boolean ensureBassBoost() {
        if (player == null) return false;

        if (bassBoost != null) {
            try {
                if (bassBoost.hasControl()) {
                    return true;
                }
                Log.w(TAG, "BassBoost lost control; recreating");
                bassBoost.release();
            } catch (Exception error) {
                Log.w(TAG, "BassBoost state check failed; recreating", error);
            }
            bassBoost = null;
        }

        int sessionId = getValidSessionId();
        if (sessionId == AudioManager.ERROR) return false;

        try {
            bassBoost = new BassBoost(0, sessionId);
            if (!bassBoost.hasControl()) {
                Log.w(TAG, "BassBoost created without control on session " + sessionId);
                bassBoost.release();
                bassBoost = null;
                return false;
            }
            return true;
        } catch (Exception error) {
            Log.w(TAG, "BassBoost unavailable on session " + sessionId, error);
            if (bassBoost != null) {
                try {
                    bassBoost.release();
                } catch (Exception ignored) {}
                bassBoost = null;
            }
            return false;
        }
    }

    private boolean ensureReverb() {
        if (player == null) return false;

        if (reverb != null) {
            try {
                if (reverb.hasControl()) {
                    return true;
                }
                Log.w(TAG, "PresetReverb lost control; recreating");
                detachAuxReverbSafely();
                reverb.release();
            } catch (Exception error) {
                Log.w(TAG, "PresetReverb state check failed; recreating", error);
            }
            reverb = null;
        }

        try {
            // PresetReverb is an auxiliary effect and must use global output mix session 0.
            reverb = new PresetReverb(0, 0);
            if (!reverb.hasControl()) {
                Log.w(TAG, "PresetReverb created without control on session 0");
                reverb.release();
                reverb = null;
                return false;
            }
            player.attachAuxEffect(reverb.getId());
            player.setAuxEffectSendLevel(0.0f);
            return true;
        } catch (Exception error) {
            Log.w(TAG, "PresetReverb unavailable or auxiliary routing failed", error);
            detachAuxReverbSafely();
            if (reverb != null) {
                try {
                    reverb.release();
                } catch (Exception ignored) {}
                reverb = null;
            }
            return false;
        }
    }

    private void detachAuxReverbSafely() {
        if (player == null) return;
        try {
            player.setAuxEffectSendLevel(0.0f);
            player.attachAuxEffect(0);
        } catch (Exception error) {
            Log.w(TAG, "Could not detach auxiliary reverb from MediaPlayer", error);
        }
    }

    @PluginMethod
    public void setEffect(PluginCall call) {
        if (player == null) {
            call.reject("Play a song before selecting an effect.");
            return;
        }

        if (!playbackPrepared) {
            call.reject("Playback is still preparing. Please wait a moment.");
            return;
        }

        String effect = call.getString("effect", "off").toLowerCase();

        if (effect.equals("off")) {
            disableAllAudioEffects();

            JSObject result = new JSObject();
            result.put("effect", "off");
            result.put("applied", true);
            result.put("equalizerAvailable", equalizer != null);
            result.put("bassBoostAvailable", bassBoost != null);
            result.put("reverbAvailable", reverb != null);
            call.resolve(result);
            return;
        }

        boolean needsEq = hasEqualizerProfile(effect);
        short bassStrength = getBassBoostStrength(effect);
        short reverbPreset = getReverbPreset(effect);
        float reverbSendLevel = getReverbSendLevel(effect);

        boolean eqApplied = false;
        boolean bassApplied = false;
        boolean reverbApplied = false;

        try {
            if (needsEq) {
                if (ensureEqualizer()) {
                    applyEqualizerPreset(effect);
                    equalizer.setEnabled(true);
                    eqApplied = true;
                }
            } else if (equalizer != null) {
                try {
                    equalizer.setEnabled(false);
                } catch (Exception error) {
                    Log.w(TAG, "Failed to disable Equalizer", error);
                }
            }

            if (bassStrength > 0) {
                if (ensureBassBoost()) {
                    if (bassBoost.getStrengthSupported()) {
                        bassBoost.setStrength(bassStrength);
                    } else {
                        Log.w(TAG, "BassBoost strength control unsupported; using fixed boost");
                    }
                    bassBoost.setEnabled(true);
                    bassApplied = true;
                }
            } else if (bassBoost != null) {
                try {
                    if (bassBoost.getStrengthSupported()) {
                        bassBoost.setStrength((short) 0);
                    }
                    bassBoost.setEnabled(false);
                } catch (Exception error) {
                    Log.w(TAG, "Failed to disable BassBoost", error);
                }
            }

            if (reverbPreset != PresetReverb.PRESET_NONE) {
                if (ensureReverb()) {
                    reverb.setPreset(reverbPreset);
                    reverb.setEnabled(true);
                    player.attachAuxEffect(reverb.getId());
                    player.setAuxEffectSendLevel(reverbSendLevel);
                    reverbApplied = true;
                }
            } else if (reverb != null) {
                try {
                    player.setAuxEffectSendLevel(0.0f);
                    reverb.setPreset(PresetReverb.PRESET_NONE);
                    reverb.setEnabled(false);
                } catch (Exception error) {
                    Log.w(TAG, "Failed to disable PresetReverb", error);
                }
            }

            boolean applied = eqApplied || bassApplied || reverbApplied;

            JSObject result = new JSObject();
            result.put("effect", effect);
            result.put("applied", applied);
            result.put("equalizerAvailable", eqApplied);
            result.put("bassBoostAvailable", bassApplied);
            result.put("reverbAvailable", reverbApplied);
            if (!applied) {
                result.put("reason", "This audio effect is not supported on this device.");
            }

            call.resolve(result);

        } catch (Exception error) {
            Log.w(TAG, "Audio effect could not be applied: " + effect, error);
            call.reject("Audio effect could not be applied: " + error.getMessage(), error);
        }
    }

    private void disableAllAudioEffects() {
        if (equalizer != null) {
            try {
                equalizer.setEnabled(false);
            } catch (Exception error) {
                Log.w(TAG, "Failed to disable Equalizer", error);
            }
        }

        if (bassBoost != null) {
            try {
                if (bassBoost.getStrengthSupported()) {
                    bassBoost.setStrength((short) 0);
                }
                bassBoost.setEnabled(false);
            } catch (Exception error) {
                Log.w(TAG, "Failed to disable BassBoost", error);
            }
        }

        if (reverb != null) {
            try {
                if (player != null) {
                    player.setAuxEffectSendLevel(0.0f);
                }
                reverb.setPreset(PresetReverb.PRESET_NONE);
                reverb.setEnabled(false);
            } catch (Exception error) {
                Log.w(TAG, "Failed to disable PresetReverb", error);
            }
        }
    }

    private boolean hasEqualizerProfile(String effect) {
        switch (effect) {
            case "bass boost":
            case "bass mic":
            case "big house":
            case "deep clear":
            case "clear vocals":
            case "lo-fi":
            case "fm effect":
            case "sweet":
            case "air light":
                return true;
            default:
                return false;
        }
    }

    private short getBassBoostStrength(String effect) {
        if (effect.equals("bass boost") ||
            effect.equals("bass mic") ||
            effect.equals("big house")) {
            return 850;
        }
        if (effect.equals("deep clear")) {
            return 500;
        }
        if (effect.equals("lo-fi")) {
            return 250;
        }
        return 0;
    }

    private short getReverbPreset(String effect) {
        if (effect.equals("reverb") || effect.equals("hall effect")) {
            return PresetReverb.PRESET_LARGEHALL;
        }
        if (effect.equals("echo") || effect.equals("air light")) {
            return PresetReverb.PRESET_MEDIUMROOM;
        }
        if (effect.equals("sweet")) {
            return PresetReverb.PRESET_SMALLROOM;
        }
        return PresetReverb.PRESET_NONE;
    }

    private float getReverbSendLevel(String effect) {
        if (effect.equals("reverb") || effect.equals("hall effect")) {
            return 0.90f;
        }
        if (effect.equals("echo") || effect.equals("air light")) {
            return 0.75f;
        }
        if (effect.equals("sweet")) {
            return 0.65f;
        }
        return 0.0f;
    }

    private void applyEqualizerPreset(String effect) {
        if (equalizer == null) return;

        short bands = equalizer.getNumberOfBands();
        short[] range = equalizer.getBandLevelRange();

        float[] profile;

        switch (effect) {
            case "bass boost":
            case "bass mic":
                profile = new float[]{8, 6, 3, 0, -2};
                break;

            case "big house":
                profile = new float[]{8, 5, 0, 4, 7};
                break;

            case "deep clear":
                profile = new float[]{6, 3, 0, 3, 5};
                break;

            case "clear vocals":
                profile = new float[]{-4, -2, 3, 6, 4};
                break;

            case "lo-fi":
                profile = new float[]{4, 1, -2, -1, 3};
                break;

            case "fm effect":
                profile = new float[]{-3, 2, 5, 2, -3};
                break;

            case "sweet":
                profile = new float[]{3, 2, 1, 3, 4};
                break;

            case "air light":
                profile = new float[]{-2, 0, 2, 4, 6};
                break;

            default:
                profile = new float[]{0, 0, 0, 0, 0};
                break;
        }

        for (short i = 0; i < bands; i++) {
            int profileIndex = Math.min(
                profile.length - 1,
                (int) ((i * profile.length) / Math.max(1, bands))
            );

            int level = Math.round(profile[profileIndex] * 100);

            level = Math.max(range[0], Math.min(range[1], level));

            equalizer.setBandLevel(i, (short) level);
        }
    }

    @PluginMethod
    public void getEqualizerInfo(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", false);
        result.put("bands", 0);
        result.put("minLevel", 0);
        result.put("maxLevel", 0);
        result.put("centerFrequencies", new JSArray());
        result.put("bandFreqRanges", new JSArray());

        if (player == null || !playbackPrepared) {
            call.resolve(result);
            return;
        }

        try {
            if (!ensureEqualizer()) {
                call.resolve(result);
                return;
            }

            short bands = equalizer.getNumberOfBands();
            short[] range = equalizer.getBandLevelRange();

            JSArray centerFrequencies = new JSArray();
            JSArray bandFreqRanges = new JSArray();

            for (short i = 0; i < bands; i++) {
                try {
                    centerFrequencies.put(Integer.valueOf(equalizer.getCenterFreq(i)));
                } catch (Exception ignored) {
                    centerFrequencies.put(0);
                }

                try {
                    int[] freqRange = equalizer.getBandFreqRange(i);
                    JSArray pair = new JSArray();
                    pair.put(Integer.valueOf(freqRange != null && freqRange.length > 0 ? freqRange[0] : 0));
                    pair.put(Integer.valueOf(freqRange != null && freqRange.length > 1 ? freqRange[1] : 0));
                    bandFreqRanges.put(pair);
                } catch (Exception ignored) {
                    JSArray pair = new JSArray();
                    pair.put(0);
                    pair.put(0);
                    bandFreqRanges.put(pair);
                }
            }

            result.put("available", true);
            result.put("bands", bands);
            result.put("minLevel", range.length > 0 ? range[0] : -1500);
            result.put("maxLevel", range.length > 1 ? range[1] : 1500);
            result.put("centerFrequencies", centerFrequencies);
            result.put("bandFreqRanges", bandFreqRanges);
        } catch (Exception error) {
            Log.w(TAG, "Could not read equalizer info", error);
        }

        call.resolve(result);
    }

    @PluginMethod
    public void setEqualizer(PluginCall call) {
        if (player == null) {
            call.reject("Play a song before adjusting the equalizer.");
            return;
        }

        if (!playbackPrepared) {
            call.reject("Playback is still preparing. Please wait a moment.");
            return;
        }

        if (!ensureEqualizer()) {
            call.reject("Equalizer is not available on this device.");
            return;
        }

        JSONArray levels = call.getArray("levels");

        if (levels == null) {
            call.reject("Equalizer levels are required.");
            return;
        }

        try {
            short[] range = equalizer.getBandLevelRange();
            short bands = equalizer.getNumberOfBands();

            for (int i = 0; i < Math.min(levels.length(), bands); i++) {
                int level = levels.getInt(i);
                level = Math.max(range[0], Math.min(range[1], level));
                equalizer.setBandLevel((short) i, (short) level);
            }

            equalizer.setEnabled(true);
            call.resolve();

        } catch (Exception error) {
            Log.w(TAG, "Equalizer update failed", error);
            call.reject("Equalizer update failed: " + error.getMessage(), error);
        }
    }

    private void releaseAudioEffects() {
        try {
            if (equalizer != null) {
                equalizer.setEnabled(false);
                equalizer.release();
            }
        } catch (Exception error) {
            Log.w(TAG, "Failed to release Equalizer", error);
        }

        try {
            if (bassBoost != null) {
                bassBoost.setEnabled(false);
                bassBoost.release();
            }
        } catch (Exception error) {
            Log.w(TAG, "Failed to release BassBoost", error);
        }

        try {
            detachAuxReverbSafely();
            if (reverb != null) {
                reverb.setEnabled(false);
                reverb.release();
            }
        } catch (Exception error) {
            Log.w(TAG, "Failed to release PresetReverb", error);
        }

        equalizer = null;
        bassBoost = null;
        reverb = null;
    }

    // ---------------- LIVE FFT VISUALIZER ----------------

    @PluginMethod
    public void startVisualizer(PluginCall call) {
        if (player == null) {
            call.reject("Play a song before starting the visualizer.");
            return;
        }

        if (!playbackPrepared) {
            call.reject("Playback is still preparing. Please wait a moment.");
            return;
        }

        if (getPermissionState("visualizer") != PermissionState.GRANTED) {
            requestPermissionForAlias("visualizer", call, "visualizerPermissionCallback");
            return;
        }

        startVisualizerInternal(call);
    }

    @PermissionCallback
    private void visualizerPermissionCallback(PluginCall call) {
        if (getPermissionState("visualizer") == PermissionState.GRANTED) {
            startVisualizerInternal(call);
        } else {
            call.reject("Microphone permission is needed for Android audio visualization.");
        }
    }

    private void startVisualizerInternal(PluginCall call) {
        try {
            stopVisualizerInternal();

            if (player == null) {
                call.reject("No track is loaded.");
                return;
            }

            if (!playbackPrepared) {
                call.reject("Playback is still preparing. Please wait a moment.");
                return;
            }

            int sessionId = getValidSessionId();
            if (sessionId == AudioManager.ERROR) {
                call.reject("Live visualizer could not attach to a valid audio session.");
                return;
            }

            final int[] range = Visualizer.getCaptureSizeRange();
            final int captureSize = range[1];
            final Visualizer activeVisualizer = new Visualizer(sessionId);
            visualizer = activeVisualizer;

            activeVisualizer.setCaptureSize(captureSize);

            activeVisualizer.setDataCaptureListener(
                new Visualizer.OnDataCaptureListener() {
                    @Override
                    public void onWaveFormDataCapture(
                        Visualizer source,
                        byte[] waveform,
                        int samplingRate
                    ) {}

                    @Override
                    public void onFftDataCapture(
                        Visualizer source,
                        byte[] fft,
                        int samplingRate
                    ) {
                        // Ignore callbacks from a visualizer that has already
                        // been stopped or replaced by a newer instance.
                        if (source != AudixAudioPlugin.this.visualizer) return;

                        JSObject data = buildFftData(fft, samplingRate, captureSize);

                        notifyListeners("audioFft", data);
                    }
                },
                Visualizer.getMaxCaptureRate(),
                false,
                true
            );

            activeVisualizer.setEnabled(true);

            JSObject result = new JSObject();
            result.put("active", true);
            result.put("captureSize", captureSize);

            call.resolve(result);

        } catch (Exception error) {
            Log.w(TAG, "Live visualizer could not start", error);
            stopVisualizerInternal();
            call.reject("Live visualizer could not start: " + error.getMessage(), error);
        }
    }

    /**
     * Emits one consistent FFT payload for every visualizer surface.
     *
     * The Android Visualizer capture size is device-dependent (commonly 1024,
     * not a hard-coded 2048). The payload exposes the actual fftSize, binCount
     * and binWidthHz so React can map 20-60/60-250/250-4000/4000+ Hz ranges
     * correctly. "levels" remains the existing 48-band log display used by the
     * current UI; "bins" adds normalised linear magnitudes for analysis.
     */
    private JSObject buildFftData(byte[] fft, int samplingRate, int captureSize) {
        JSObject data = new JSObject();
        JSArray levels = new JSArray();
        JSArray bins = new JSArray();

        int fftSize = 0;
        int binCount = 0;

        if (fft != null && fft.length >= 4 && samplingRate > 0) {
            fftSize = captureSize > 0
                ? Math.min(captureSize, fft.length)
                : fft.length;
            fftSize -= fftSize % 2;
            binCount = fftSize / 2;
        }

        if (binCount < 2) {
            for (int i = 0; i < FFT_DISPLAY_BANDS; i++) levels.put(0);
            data.put("levels", levels);
            data.put("bins", bins);
            data.put("fftSize", fftSize);
            data.put("binCount", binCount);
            data.put("binWidthHz", 0.0);
            data.put("samplingRate", samplingRate);
            data.put("captureSize", captureSize);
            return data;
        }

        double normalization = Math.max(1.0, fftSize / 2.0);
        double[] magnitudes = new double[binCount];

        for (int bin = 0; bin < binCount; bin++) {
            int index = bin * 2;
            double real = fft[index];
            double imaginary = fft[index + 1];
            double magnitude = Math.hypot(real, imaginary) / normalization;

            magnitudes[bin] = Math.max(0.0, Math.min(1.0, magnitude));
            bins.put(Double.valueOf(magnitudes[bin]));
        }

        double nyquist = samplingRate / 2.0;
        double minFrequency = Math.min(FFT_MIN_FREQUENCY_HZ, nyquist / 2.0);
        double frequencyRatio = Math.max(1.000001, nyquist / minFrequency);

        for (int band = 0; band < FFT_DISPLAY_BANDS; band++) {
            double lowerHz = minFrequency *
                Math.pow(frequencyRatio, (double) band / FFT_DISPLAY_BANDS);
            double upperHz = minFrequency *
                Math.pow(frequencyRatio, (double) (band + 1) / FFT_DISPLAY_BANDS);

            int startBin = (int) Math.floor(lowerHz * fftSize / samplingRate);
            int endBin = (int) Math.floor(upperHz * fftSize / samplingRate);

            // Skip DC and keep the final band inside the real FFT bins.
            startBin = Math.max(1, startBin);
            endBin = Math.min(binCount - 1, Math.max(startBin, endBin));

            if (startBin > endBin) {
                levels.put(0);
                continue;
            }

            double magnitudeSquaredSum = 0.0;
            int binsUsed = 0;

            for (int bin = startBin; bin <= endBin; bin++) {
                double magnitude = magnitudes[bin];
                magnitudeSquaredSum += magnitude * magnitude;
                binsUsed++;
            }

            if (binsUsed == 0) {
                levels.put(0);
                continue;
            }

            double rmsMagnitude = Math.sqrt(magnitudeSquaredSum / binsUsed);
            double decibels = 20.0 * Math.log10(rmsMagnitude + 0.0000001);
            double displayValue =
                ((decibels + FFT_DYNAMIC_RANGE_DB) / FFT_DYNAMIC_RANGE_DB) * 100.0;

            levels.put((int) Math.round(Math.max(0.0, Math.min(100.0, displayValue))));
        }

        data.put("levels", levels);
        data.put("bins", bins);
        data.put("fftSize", fftSize);
        data.put("binCount", binCount);
        data.put("binWidthHz", samplingRate / (double) fftSize);
        data.put("samplingRate", samplingRate);
        data.put("captureSize", captureSize);

        return data;
    }

    @PluginMethod
    public void stopVisualizer(PluginCall call) {
        stopVisualizerInternal();
        call.resolve();
    }

    private void stopVisualizerInternal() {
        if (visualizer != null) {
            try {
                visualizer.setEnabled(false);
                visualizer.release();
            } catch (Exception error) {
                Log.w(TAG, "Failed to stop Visualizer cleanly", error);
            }

            visualizer = null;
        }
    }

    // ---------------- PLAYBACK STATE ----------------

    @PluginMethod
    public void getPlaybackState(PluginCall call) {
        JSObject result = new JSObject();

        boolean playing = false;
        int position = 0;
        int duration = 0;

        try {
            if (player != null) {
                playing = playbackPrepared && player.isPlaying();
                position = player.getCurrentPosition();
                duration = player.getDuration();
            }
        } catch (Exception ignored) {}

        result.put("uri", currentUri);
        result.put("playing", playing);
        result.put("position", position);
        result.put("duration", duration);
        result.put("prepared", playbackPrepared);

        call.resolve(result);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        // stop() is an explicit user action, so reset playback preferences.
        // Track changes deliberately keep them.
        stopAndRelease("Playback was stopped.");
        resetPlaybackParams();
        call.resolve();
    }

    // ---------------- MASTER VOLUME ----------------

    @PluginMethod
    public void setVolume(PluginCall call) {
        Double leftValue = call.getDouble("left");
        Double rightValue = call.getDouble("right");
        Double volumeValue = call.getDouble("volume");

        float fallbackLeft = leftValue != null
            ? leftValue.floatValue()
            : volumeValue != null
                ? volumeValue.floatValue()
                : currentLeftVolume;
        float fallbackRight = rightValue != null
            ? rightValue.floatValue()
            : volumeValue != null
                ? volumeValue.floatValue()
                : currentRightVolume;

        currentLeftVolume = clamp01(fallbackLeft);
        currentRightVolume = clamp01(fallbackRight);

        if (player != null && playbackPrepared) {
            try {
                player.setVolume(currentLeftVolume, currentRightVolume);
            } catch (Exception error) {
                Log.w(TAG, "Could not set MediaPlayer volume", error);
            }
        }

        JSObject result = new JSObject();
        result.put("left", currentLeftVolume);
        result.put("right", currentRightVolume);
        result.put("volume", (currentLeftVolume + currentRightVolume) / 2.0f);
        call.resolve(result);
    }

    @PluginMethod
    public void getVolume(PluginCall call) {
        JSObject result = new JSObject();
        result.put("left", currentLeftVolume);
        result.put("right", currentRightVolume);
        result.put("volume", (currentLeftVolume + currentRightVolume) / 2.0f);
        call.resolve(result);
    }

    private static float clamp01(float value) {
        if (Float.isNaN(value)) return 1.0f;
        return Math.max(0.0f, Math.min(1.0f, value));
    }

    // ---------------- CLEANUP ----------------

    private void stopAndRelease(String pendingReason) {
        playbackToken++;
        playbackPrepared = false;

        PluginCall pending = pendingPlayCall;
        pendingPlayCall = null;

        if (pending != null) {
            try {
                pending.reject(pendingReason);
            } catch (Exception error) {
                Log.w(TAG, "Could not reject pending playback request", error);
            }
        }

        stopVisualizerInternal();
        releaseAudioEffects();

        if (player != null) {
            try {
                player.stop();
            } catch (Exception ignored) {}

            try {
                player.release();
            } catch (Exception ignored) {}

            player = null;
        }

        currentUri = "";
    }

    private void resetPlaybackParams() {
        currentSpeed = 1.0f;
        currentPitch = 1.0f;
    }

    @Override
    protected void handleOnDestroy() {
        stopAndRelease("Playback plugin was destroyed.");
        resetPlaybackParams();
        super.handleOnDestroy();
    }
}
