import { useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  AudioLines,
  AudioWaveform,
  Home,
  Library,
  Music2,
  Palette,
  Play,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  WandSparkles
} from 'lucide-react';
import NowPlayingView from '../components/NowPlayingView';
import PaletteCreator from '../components/PaletteCreator';
import VisualizerStudio from '../components/VisualizerStudio';
import MetallicVolumeKnob from '../components/MetallicVolumeKnob';
import ManualEqualizer from '../components/ManualEqualizer';
import OrbVisualizer from '../components/OrbVisualizer';
import { AudioAnalyzer } from '../visualizer/audioAnalysis';
import {
  BUILT_IN_PALETTES,
  applyPaletteToDocument,
  derivePaletteFromSingleColor,
  loadActivePaletteId,
  loadApplyColorToAll,
  loadCustomPalettes,
  saveActivePaletteId,
  saveApplyColorToAll,
  saveCustomPalettes
} from '../palette/paletteStore';
import type {
  AudixAudioPlugin,
  PaletteColors,
  PluginListenerHandle,
  SavedPalette,
  Song,
  Tab
} from '../types/audix';

const AudixAudio = registerPlugin<AudixAudioPlugin>('AudixAudio');

const effects = [
  'Reverb',
  'Hall Effect',
  'Echo',
  'Clear Vocals',
  'Big House',
  'Deep Clear',
  'Lo-Fi',
  'Air Light',
  'FM Effect',
  'Bass Mic',
  'Sweet'
];

const formatTime = (ms: number) => {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

type EffectResult = Awaited<ReturnType<AudixAudioPlugin['setEffect']>>;

const isEffectApplied = (result: EffectResult) =>
  result.applied ??
  (result.equalizerAvailable ||
    result.bassBoostAvailable ||
    result.reverbAvailable);

const FFT_BIN_COUNT = 48;

export default function App() {
  const [tab, setTab] = useState<Tab>('Home');
  const [songs, setSongs] = useState<Song[]>([]);
  const [current, setCurrent] = useState<Song | null>(null);

  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);

  const [speed, setSpeed] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [activeEffect, setActiveEffect] = useState('');

  // Refs keep native calls in sync with the latest UI state and let playback
  // listeners read fresh values without being re-registered on every render.
  const speedRef = useRef(speed);
  const pitchRef = useRef(pitch);
  const activeEffectRef = useRef(activeEffect);
  const currentRef = useRef<Song | null>(null);
  const songsRef = useRef<Song[]>([]);
  const playSongRef = useRef<(song: Song) => void>(() => {});
  const playRequestIdRef = useRef(0);
  const visualizerRequestIdRef = useRef(0);
  const preparingRef = useRef(false);
  const playerReadyRef = useRef(false);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    pitchRef.current = pitch;
  }, [pitch]);

  useEffect(() => {
    activeEffectRef.current = activeEffect;
  }, [activeEffect]);

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  useEffect(() => {
    songsRef.current = songs;
  }, [songs]);

  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(
    'Scan your device to find music stored on your phone.'
  );

  const [fftLevels, setFftLevels] = useState<number[]>(
    Array(FFT_BIN_COUNT).fill(0)
  );
  const [visualizerMessage, setVisualizerMessage] = useState(
    'Start music playback to activate the visualizer.'
  );
  const [visualizerBlocked, setVisualizerBlocked] = useState(false);
  const [visualizerAttempt, setVisualizerAttempt] = useState(0);
  const [appVisible, setAppVisible] = useState(() => !document.hidden);
  const [studioOpen, setStudioOpen] = useState(false);
  const [visualizerSensitivity, setVisualizerSensitivity] = useState(0.55);
  const [volume, setVolume] = useState(1);

  const [manualEq, setManualEq] = useState<number[]>([0, 0, 0, 0, 0]);
  const [eqAvailable, setEqAvailable] = useState(false);
  const [eqMessage, setEqMessage] = useState('Play a song to check Android Equalizer support.');

  const analyzerRef = useRef<AudioAnalyzer>(new AudioAnalyzer());
  const sensitivityRef = useRef(visualizerSensitivity);

  useEffect(() => {
    sensitivityRef.current = visualizerSensitivity;
  }, [visualizerSensitivity]);

  // Palette Creator state
  const [customPalettes, setCustomPalettes] = useState<SavedPalette[]>(() =>
    loadCustomPalettes()
  );
  const [activePaletteId, setActivePaletteId] = useState<string>(() =>
    loadActivePaletteId()
  );
  const [applyToAll, setApplyToAll] = useState<boolean>(() =>
    loadApplyColorToAll()
  );

  const allPalettes = useMemo(
    () => [...BUILT_IN_PALETTES, ...customPalettes],
    [customPalettes]
  );

  const [activeColors, setActiveColors] = useState<PaletteColors>(() => {
    const initialList = [...BUILT_IN_PALETTES, ...loadCustomPalettes()];
    const matched =
      initialList.find(p => p.id === loadActivePaletteId()) ??
      BUILT_IN_PALETTES[0];
    return matched.colors;
  });

  useEffect(() => {
    applyPaletteToDocument(activeColors);
  }, [activeColors]);

  const isAndroid = Capacitor.getPlatform() === 'android';

  useEffect(() => {
    if (!isAndroid) return;
    AudixAudio.getVolume()
      .then(state => setVolume(Math.max(0, Math.min(1, state.volume))))
      .catch(() => {});
  }, [isAndroid]);

  const applyVolume = (value: number) => {
    const next = Math.max(0, Math.min(1, value));
    setVolume(next);
    if (isAndroid) {
      void AudixAudio.setVolume({ left: next, right: next, volume: next }).catch(() => {});
    }
  };

  const refreshEqualizerInfo = async () => {
    if (!isAndroid) {
      setEqAvailable(false);
      setEqMessage('Manual equalizer requires Android MediaPlayer Equalizer.');
      return;
    }

    try {
      const info = await AudixAudio.getEqualizerInfo();
      setEqAvailable(info.available);
      setEqMessage(
        info.available
          ? `Android Equalizer connected · ${info.bands || 5} native bands · range ${(info.minLevel / 100).toFixed(1)}…${(info.maxLevel / 100).toFixed(1)} dB.`
          : current && playing
            ? 'Equalizer is not available on this device.'
            : 'Play a song before adjusting the equalizer.'
      );
    } catch {
      setEqAvailable(false);
      setEqMessage('Equalizer is not available on this device.');
    }
  };

  useEffect(() => {
    void refreshEqualizerInfo();
  }, [isAndroid, current?.id, playing]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyManualEqualizer = async (valuesDb: number[]) => {
    if (!isAndroid) {
      setEqAvailable(false);
      setEqMessage('Manual equalizer requires Android MediaPlayer Equalizer.');
      return;
    }

    if (!current || !playing) {
      setEqAvailable(false);
      setEqMessage('Play a song before adjusting the equalizer.');
      return;
    }

    try {
      const info = await AudixAudio.getEqualizerInfo();
      if (!info.available) {
        setEqAvailable(false);
        setEqMessage('Equalizer is not available on this device.');
        return;
      }

      const nativeBands = Math.max(1, info.bands || 5);
      const minDb = (info.minLevel || -1500) / 100;
      const maxDb = (info.maxLevel || 1500) / 100;

      // Map five logical bands onto the device's actual Android band count.
      // Android Equalizer expects band levels in millibels (1 dB = 100 mB).
      const levels = new Array<number>(nativeBands).fill(0);

      for (let i = 0; i < nativeBands; i++) {
        const logicalIndex = Math.min(4, Math.floor((i * 5) / nativeBands));
        const db = Math.max(minDb, Math.min(maxDb, valuesDb[logicalIndex] ?? 0));
        levels[i] = Math.round(db * 100);
      }

      await AudixAudio.setEqualizer({ levels });

      setEqAvailable(true);
      setEqMessage('Manual equalizer applied to Android Equalizer.');
    } catch (error) {
      setEqAvailable(false);
      setEqMessage(
        error instanceof Error
          ? `Equalizer update failed: ${error.message}`
          : 'Equalizer update failed.'
      );
    }
  };

  // Palette management callbacks
  const handleToggleApplyToAll = (next: boolean) => {
    setApplyToAll(next);
    saveApplyColorToAll(next);
    if (next) {
      setActiveColors(prev => derivePaletteFromSingleColor(prev[0]));
    }
  };

  const handleUpdateLiveColors = (colors: PaletteColors, paletteId?: string) => {
    setActiveColors(colors);
    if (paletteId) {
      setActivePaletteId(paletteId);
      saveActivePaletteId(paletteId);
    }
  };

  const handleSelectPalette = (palette: SavedPalette) => {
    setActivePaletteId(palette.id);
    saveActivePaletteId(palette.id);
    setActiveColors(palette.colors);
  };

  const handleSavePalette = (
    name: string,
    colors: PaletteColors,
    editingId?: string
  ) => {
    if (editingId) {
      const updated = customPalettes.map(p =>
        p.id === editingId ? { ...p, name, colors } : p
      );
      setCustomPalettes(updated);
      saveCustomPalettes(updated);
      setActivePaletteId(editingId);
      saveActivePaletteId(editingId);
      setActiveColors(colors);
      return;
    }

    const id = `custom-${Date.now()}`;
    const newPalette: SavedPalette = {
      id,
      name,
      colors,
      builtIn: false
    };
    const updated = [...customPalettes, newPalette];
    setCustomPalettes(updated);
    saveCustomPalettes(updated);
    setActivePaletteId(id);
    saveActivePaletteId(id);
    setActiveColors(colors);
  };

  const handleDeletePalette = (id: string) => {
    const updated = customPalettes.filter(p => p.id !== id);
    setCustomPalettes(updated);
    saveCustomPalettes(updated);
    if (activePaletteId === id) {
      const fallback = BUILT_IN_PALETTES[0];
      setActivePaletteId(fallback.id);
      saveActivePaletteId(fallback.id);
      setActiveColors(fallback.colors);
    }
  };

  // Scan phone music
  const scanMusic = async () => {
    if (!isAndroid) {
      setMessage('Local device music scanning is available in the Android app.');
      return;
    }

    setLoading(true);
    setMessage('Requesting audio permission and scanning your music…');

    try {
      const result = await AudixAudio.listSongs();
      const foundSongs = result.songs ?? [];

      setSongs(foundSongs);

      setMessage(
        foundSongs.length
          ? `Found ${foundSongs.length} audio tracks on your device.`
          : 'No music files found. Add audio files to your phone and scan again.'
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Could not access device music. Please allow audio permission.'
      );
    } finally {
      setLoading(false);
    }
  };

  // Play a song
  const playSong = async (song: Song) => {
    const requestId = ++playRequestIdRef.current;

    preparingRef.current = true;
    playerReadyRef.current = false;
    currentRef.current = song;
    setCurrent(song);
    setPlaying(false);
    setPosition(0);
    setDuration(song.duration || 0);

    try {
      const result = await AudixAudio.play({
        uri: song.uri,
        speed: speedRef.current,
        pitch: pitchRef.current
      });

      if (requestId !== playRequestIdRef.current) return;

      setPlaying(result.playing);
      setDuration(result.duration || song.duration || 0);
      setPosition(0);
      setTab('Home');
      playerReadyRef.current = true;

      let settingsWarning = '';

      try {
        await AudixAudio.setSpeed({ speed: speedRef.current });
        if (requestId !== playRequestIdRef.current) return;
      } catch (error) {
        settingsWarning =
          error instanceof Error
            ? `speed: ${error.message}`
            : 'speed could not be applied';
      }

      try {
        await AudixAudio.setPitch({ pitch: pitchRef.current });
        if (requestId !== playRequestIdRef.current) return;
      } catch (error) {
        const pitchWarning =
          error instanceof Error
            ? `pitch: ${error.message}`
            : 'pitch could not be applied';

        settingsWarning = settingsWarning
          ? `${settingsWarning}; ${pitchWarning}`
          : pitchWarning;
      }

      const effect = activeEffectRef.current;
      let effectWarning = '';

      if (effect) {
        try {
          const effectResult = await AudixAudio.setEffect({ effect });

          if (requestId !== playRequestIdRef.current) return;

          if (!isEffectApplied(effectResult)) {
            activeEffectRef.current = '';
            setActiveEffect('');
            setMessage(
              `Now playing: ${song.title} (${effect} unavailable on this device)`
            );
            return;
          }
        } catch (error) {
          if (requestId !== playRequestIdRef.current) return;

          activeEffectRef.current = '';
          setActiveEffect('');
          effectWarning =
            error instanceof Error
              ? `effect: ${error.message}`
              : 'effect could not be applied';
        }
      }

      const settingsSummary = [settingsWarning, effectWarning]
        .filter(Boolean)
        .join('; ');

      setMessage(
        `Now playing: ${song.title}${
          settingsSummary ? ` (${settingsSummary})` : ''
        }`
      );
    } catch (error) {
      if (requestId !== playRequestIdRef.current) return;

      playerReadyRef.current = false;
      setPlaying(false);
      setMessage(
        error instanceof Error ? error.message : 'Unable to play this track.'
      );
    } finally {
      if (requestId === playRequestIdRef.current) {
        preparingRef.current = false;
      }
    }
  };

  useEffect(() => {
    playSongRef.current = song => {
      void playSong(song);
    };
  }, [playSong]);

  // Native playback completion and error events
  useEffect(() => {
    if (!isAndroid) return;

    let disposed = false;
    let completedListener: PluginListenerHandle | undefined;
    let errorListener: PluginListenerHandle | undefined;

    const subscribe = async () => {
      const completed = await AudixAudio.addListener(
        'playbackCompleted',
        data => {
          if (disposed) return;

          const song = currentRef.current;
          if (!song) return;

          // Ignore a completion event that arrived after the user already
          // selected a different track.
          if (data?.uri && data.uri !== song.uri) return;

          // Invalidate any settings still being applied for the finished
          // track. MediaPlayer remains prepared once it completes.
          playRequestIdRef.current += 1;
          preparingRef.current = false;
          playerReadyRef.current = true;
          setPlaying(false);

          const list = songsRef.current;
          const index = list.findIndex(item => item.id === song.id);

          if (index >= 0 && index < list.length - 1) {
            playSongRef.current(list[index + 1]);
            return;
          }

          setMessage(`Finished playing ${song.title}.`);
        }
      );

      if (disposed) {
        await completed.remove();
        return;
      }

      completedListener = completed;

      const playbackError = await AudixAudio.addListener(
        'playbackError',
        data => {
          if (disposed) return;

          const song = currentRef.current;

          // Ignore an error event that belongs to a track the user already
          // replaced.
          if (song && data?.uri && data.uri !== song.uri) return;

          // Ignore the rest of any in-flight play/settings sequence.
          playRequestIdRef.current += 1;
          preparingRef.current = false;
          playerReadyRef.current = false;
          setPlaying(false);
          setMessage(
            data?.message || 'Playback stopped because of an audio error.'
          );
        }
      );

      if (disposed) {
        await playbackError.remove();
        return;
      }

      errorListener = playbackError;
    };

    void subscribe().catch(error => {
      if (!disposed) {
        setMessage(
          error instanceof Error
            ? `Playback events unavailable: ${error.message}`
            : 'Playback events unavailable.'
        );
      }
    });

    return () => {
      disposed = true;

      if (completedListener) {
        void completedListener.remove();
      }

      if (errorListener) {
        void errorListener.remove();
      }
    };
  }, [isAndroid]);

  // Play and pause
  const togglePlayback = async () => {
    if (!current) {
      setTab('Library');
      if (!songs.length) {
        await scanMusic();
      }
      return;
    }

    if (preparingRef.current) {
      setMessage('The track is still preparing. Please wait a moment.');
      return;
    }

    if (!playerReadyRef.current) {
      await playSong(current);
      return;
    }

    try {
      const state = playing
        ? await AudixAudio.pause()
        : await AudixAudio.resume();

      setPlaying(state.playing);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Playback control failed.'
      );
    }
  };

  // Previous and next
  const playRelative = (direction: number) => {
    if (!songs.length) return;

    const index = current
      ? songs.findIndex(song => song.id === current.id)
      : -1;

    if (index < 0) {
      // Previous starts at the last track and Next starts at the first.
      void playSong(songs[direction < 0 ? songs.length - 1 : 0]);
      return;
    }

    const next = (index + direction + songs.length) % songs.length;

    void playSong(songs[next]);
  };

  const handleSeek = (positionMs: number) => {
    if (!current || preparingRef.current || !playerReadyRef.current) return;

    setPosition(positionMs);

    void AudixAudio.seek({ position: positionMs }).catch(error => {
      setMessage(
        error instanceof Error ? error.message : 'Could not seek in this track.'
      );
    });
  };

  // Playback position updates only. Track completion is handled by the
  // native playbackCompleted event, never by position polling.
  useEffect(() => {
    if (!isAndroid || !current) return;

    const songId = current.id;

    const timer = window.setInterval(async () => {
      try {
        const state = await AudixAudio.getPlaybackState();

        // A track change may have happened while this request was in flight.
        if (currentRef.current?.id !== songId) return;

        setPosition(state.position);
        setDuration(state.duration || current.duration);
        setPlaying(state.playing);
      } catch {
        // Ignore temporary playback polling errors.
      }
    }, 700);

    return () => window.clearInterval(timer);
  }, [isAndroid, current?.id]);

  // Search
  const filteredSongs = useMemo(() => {
    const query = search.trim().toLowerCase();

    return songs.filter(
      song =>
        !query ||
        `${song.title} ${song.artist} ${song.album}`
          .toLowerCase()
          .includes(query)
    );
  }, [songs, search]);

  // Speed control
  const changeSpeed = async (value: number) => {
    setSpeed(value);
    speedRef.current = value;

    // The next play() applies the latest speed once the player is prepared.
    if (!current || preparingRef.current || !playerReadyRef.current) return;

    try {
      await AudixAudio.setSpeed({ speed: value });
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Speed change failed.'
      );
    }
  };

  // Pitch control
  const changePitch = async (value: number) => {
    setPitch(value);
    pitchRef.current = value;

    // The next play() applies the latest pitch once the player is prepared.
    if (!current || preparingRef.current || !playerReadyRef.current) return;

    try {
      await AudixAudio.setPitch({ pitch: value });
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Pitch change failed.'
      );
    }
  };

  // Audio effects
  const changeEffect = async (effect: string) => {
    if (!current) {
      setMessage('Play a song before selecting an audio effect.');
      return;
    }

    const selectedEffect =
      activeEffectRef.current === effect ? 'off' : effect;

    if (preparingRef.current || !playerReadyRef.current) {
      const nextEffect = selectedEffect === 'off' ? '' : selectedEffect;
      activeEffectRef.current = nextEffect;
      setActiveEffect(nextEffect);
      setMessage(
        selectedEffect === 'off'
          ? 'Audio effect turned off.'
          : `${effect} will be applied when playback is ready.`
      );
      return;
    }

    try {
      const result = await AudixAudio.setEffect({
        effect: selectedEffect
      });

      if (selectedEffect === 'off') {
        activeEffectRef.current = '';
        setActiveEffect('');
        setMessage('Audio effect turned off.');
        return;
      }

      if (!isEffectApplied(result)) {
        activeEffectRef.current = '';
        setActiveEffect('');
        setMessage(
          result.reason ||
            `${effect} is not supported on this device's audio hardware.`
        );
        return;
      }

      activeEffectRef.current = selectedEffect;
      setActiveEffect(selectedEffect);
      setMessage(`Audio effect: ${result.effect || selectedEffect}`);
    } catch (error) {
      activeEffectRef.current = '';
      setActiveEffect('');
      setMessage(
        error instanceof Error
          ? error.message
          : 'Could not apply audio effect.'
      );
    }
  };

  const retryVisualizer = () => {
    setVisualizerBlocked(false);
    setVisualizerAttempt(v => v + 1);
  };

  // Release the native visualizer while the app is backgrounded; playing
  // audio continues, and the effect restarts capture when the UI returns.
  useEffect(() => {
    const handleVisibilityChange = () => setAppVisible(!document.hidden);

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Real-time FFT visualizer (active on Now Playing, Visuals and Studio while playing on Android)
  const visualizerVisible = tab === 'Home' || tab === 'Visuals' || studioOpen;

  useEffect(() => {
    if (!isAndroid || !appVisible || !visualizerVisible || !current || !playing) {
      analyzerRef.current.reset();
      setFftLevels(Array(FFT_BIN_COUNT).fill(0));

      setVisualizerMessage(
        !isAndroid
          ? 'Live audio FFT is available in the Android app.'
          : !appVisible
            ? 'Visualizer paused while the app is in the background.'
            : !current || !playing
              ? 'Start music playback to activate the visualizer.'
              : 'Visualizer is waiting.'
      );

      if (isAndroid) {
        void AudixAudio.stopVisualizer().catch(() => {});
      }

      return;
    }

    if (visualizerBlocked) {
      analyzerRef.current.reset();
      setFftLevels(Array(FFT_BIN_COUNT).fill(0));
      return;
    }

    const requestId = ++visualizerRequestIdRef.current;
    let cancelled = false;
    let listener: { remove: () => Promise<void> } | undefined;

    const start = async () => {
      try {
        const subscription = await AudixAudio.addListener(
          'audioFft',
          data => {
            if (!cancelled) {
              const levels = data.levels
                .slice(0, FFT_BIN_COUNT)
                .map(level => Math.max(0, Math.min(100, level)));

              analyzerRef.current.update(data, sensitivityRef.current);

              setFftLevels([
                ...levels,
                ...Array(Math.max(0, FFT_BIN_COUNT - levels.length)).fill(0)
              ]);
            }
          }
        );

        if (cancelled) {
          await subscription.remove();
          return;
        }

        listener = subscription;

        const result = await AudixAudio.startVisualizer();
        const isLatestRequest =
          requestId === visualizerRequestIdRef.current;

        if (cancelled || !isLatestRequest) {
          if (isLatestRequest) {
            // The UI was closed while startVisualizer() was in flight. Stop
            // the native capture that may have started after cleanup ran.
            await AudixAudio.stopVisualizer().catch(() => {});
          }
          return;
        }

        setVisualizerMessage(
          result.active
            ? 'LIVE AUDIO FFT · DEVICE VISUALIZER'
            : 'Visualizer could not start on this device.'
        );
      } catch (error) {
        if (cancelled) return;

        if (requestId === visualizerRequestIdRef.current) {
          await AudixAudio.stopVisualizer().catch(() => {});
          setVisualizerBlocked(true);
          setFftLevels(Array(FFT_BIN_COUNT).fill(0));
          setVisualizerMessage(
            error instanceof Error
              ? error.message
              : 'Live visualizer is unavailable on this device.'
          );
        }
      }
    };

    void start();

    return () => {
      cancelled = true;

      analyzerRef.current.reset();
      void AudixAudio.stopVisualizer().catch(() => {});

      if (listener) {
        void listener.remove();
      }
    };
  }, [
    isAndroid,
    appVisible,
    visualizerVisible,
    current?.id,
    playing,
    visualizerBlocked,
    visualizerAttempt,
    studioOpen
  ]);

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <AudioWaveform size={22} />
          </div>
          <div>
            <b>AUDIX</b>
            <small>MUSIC, REIMAGINED</small>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            className="icon-btn palette-shortcut-btn"
            onClick={() => setTab('Palette')}
            aria-label="Open Palette Creator"
            title="Palette Creator"
          >
            <span
              className="mini-palette-dot"
              style={{ background: activeColors[0] }}
            />
            <Palette size={17} />
          </button>

          <button
            className="icon-btn"
            onClick={() => setTab('Library')}
            aria-label="Search music"
          >
            <Search size={19} />
          </button>
        </div>
      </header>

      {tab === 'Home' && (
        <>
          <OrbVisualizer
            frame={analyzerRef.current.frame}
            fftLevels={fftLevels}
            activeColors={activeColors}
            playing={playing}
          />

          <NowPlayingView
            current={current}
            playing={playing}
            position={position}
            duration={duration}
            fftLevels={fftLevels}
            activeColors={activeColors}
            visualizerMessage={visualizerMessage}
            canRetryVisualizer={isAndroid && playing && visualizerBlocked}
            onRetryVisualizer={retryVisualizer}
            onTogglePlayback={() => void togglePlayback()}
            onPrevious={() => playRelative(-1)}
            onNext={() => playRelative(1)}
            onSeek={handleSeek}
            formatTime={formatTime}
            onOpenStudio={() => setStudioOpen(true)}
            analysisFrame={analyzerRef.current.frame}
          />

          <MetallicVolumeKnob volume={volume} onVolumeChange={applyVolume} />

          <section className="speed-card">
            <div className="section-head">
              <span>
                <SlidersHorizontal size={15} /> SPEED CONTROL
              </span>
              <strong>{speed.toFixed(2)}×</strong>
            </div>

            <input
              aria-label="Playback speed"
              type="range"
              min="0.25"
              max="4"
              step="0.01"
              value={speed}
              onChange={e => void changeSpeed(Number(e.target.value))}
            />

            <div className="range-labels">
              <small>0.25× SLOW</small>
              <small>1× NORMAL</small>
              <small>4× FAST</small>
            </div>

            <div className="presets">
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map(v => (
                <button
                  className={speed === v ? 'selected' : ''}
                  key={v}
                  onClick={() => void changeSpeed(v)}
                >
                  {v}×
                </button>
              ))}
            </div>
          </section>

          <section className="speed-card">
            <div className="section-head">
              <span>
                <AudioLines size={15} /> PITCH CONTROL
              </span>
              <strong>{pitch.toFixed(2)}×</strong>
            </div>

            <input
              aria-label="Pitch control"
              type="range"
              min="0.5"
              max="2"
              step="0.01"
              value={pitch}
              onChange={e => void changePitch(Number(e.target.value))}
            />

            <div className="range-labels">
              <small>0.5× LOW</small>
              <small>1× NORMAL</small>
              <small>2× HIGH</small>
            </div>

            <div className="presets">
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map(v => (
                <button
                  className={pitch === v ? 'selected' : ''}
                  key={v}
                  onClick={() => void changePitch(v)}
                >
                  {v}×
                </button>
              ))}
            </div>
          </section>

          <section className="library-teaser">
            <div className="section-head">
              <span>YOUR COLLECTION</span>
              <button
                className="text-btn"
                onClick={() => setTab('Library')}
              >
                OPEN LIBRARY
              </button>
            </div>

            <div className="empty-library">
              <div>
                <Library size={25} />
              </div>

              <b>
                {songs.length
                  ? `${songs.length} songs found`
                  : 'Your music library is waiting'}
              </b>

              <small>{message}</small>

              <button
                className="scan-btn"
                onClick={() => void scanMusic()}
                disabled={loading}
              >
                {loading ? 'SCANNING…' : 'SCAN DEVICE MUSIC'}
              </button>
            </div>
          </section>
        </>
      )}

      {tab === 'Library' && (
        <section className="page-section">
          <div className="page-title">
            <span className="eyebrow">ON THIS DEVICE</span>
            <h1>
              Your <em>Library.</em>
            </h1>
            <p>Music files stored on your phone.</p>
          </div>

          <button
            className="scan-btn full"
            onClick={() => void scanMusic()}
            disabled={loading}
          >
            <RefreshCw size={16} />
            {loading ? 'SCANNING…' : 'SCAN DEVICE MUSIC'}
          </button>

          <div className="library-status">{message}</div>

          <input
            className="search-input"
            placeholder="Search songs or artists…"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />

          <div className="song-list">
            {filteredSongs.map(song => (
              <button
                key={song.id}
                className={
                  'song-item ' +
                  (current?.id === song.id ? 'song-active' : '')
                }
                onClick={() => void playSong(song)}
              >
                <span className="song-disc">
                  <Music2 size={18} />
                </span>

                <span className="song-copy">
                  <b>{song.title}</b>
                  <small>
                    {song.artist || 'Unknown artist'} ·{' '}
                    {song.album || 'Unknown album'}
                  </small>
                </span>

                <small className="song-time">
                  {formatTime(song.duration)}
                </small>

                <Play size={16} />
              </button>
            ))}
          </div>

          {!loading && songs.length === 0 && (
            <div className="empty-state">
              <Library size={32} />
              <b>No songs loaded yet</b>
              <small>
                Tap Scan Device Music and allow AUDIX to access audio files.
              </small>
            </div>
          )}
        </section>
      )}

      {tab === 'Effects' && (
        <section className="page-section">
          <div className="page-title">
            <span className="eyebrow">SHAPE YOUR SOUND</span>
            <h1>
              Sound <em>profiles.</em>
            </h1>
            <p>Choose a listening preset.</p>
          </div>

          <div className="effect-grid">
            {effects.map((effect, i) => (
              <button
                key={effect}
                className={
                  'effect ' +
                  (activeEffect === effect ? 'active' : '')
                }
                onClick={() => void changeEffect(effect)}
              >
                <span className="effect-icon">
                  {i % 3 === 0 ? (
                    <Sparkles />
                  ) : i % 3 === 1 ? (
                    <AudioLines />
                  ) : (
                    <Volume2 />
                  )}
                </span>

                <b>{effect}</b>

                <small>
                  {activeEffect === effect ? 'SELECTED' : 'SELECT PRESET'}
                </small>
              </button>
            ))}
          </div>

          <button
            className="scan-btn full"
            onClick={() => void changeEffect('off')}
            disabled={!current || !activeEffect}
          >
            TURN OFF EFFECT
          </button>

          <ManualEqualizer
            values={manualEq}
            onChange={setManualEq}
            onApply={applyManualEqualizer}
            available={eqAvailable}
            message={eqMessage}
            disabled={!current || !playing}
          />

          <div className="feature-note">
            <WandSparkles size={18} />
            <span>
              {current
                ? message
                : 'Play a song first. Available effects depend on Android device audio support.'}
            </span>
          </div>
        </section>
      )}

      {tab === 'Visuals' && (
        <section className="page-section visual-page">
          <div className="page-title">
            <span className="eyebrow">SEE YOUR SOUND</span>
            <h1>
              Audio <em>visuals.</em>
            </h1>
            <p>
              {current?.title ||
                'Start a track to bring the visualizer to life.'}
            </p>
          </div>

          <div className="visualizer">
            {Array.from({ length: 32 }, (_, i) => {
              const level = fftLevels[i] ?? 0;
              return (
                <i
                  key={i}
                  style={{
                    height: `${Math.max(4, level)}%`,
                    opacity: level > 0 ? 0.45 + (level / 100) * 0.55 : 0.25,
                    transition: 'height 80ms linear'
                  }}
                />
              );
            })}
          </div>

          <div className="visual-caption">
            {playing
              ? visualizerMessage
              : 'START PLAYBACK TO VISUALIZE'}
          </div>

          <div className="feature-note">
            <AudioWaveform size={18} />
            <span>{visualizerMessage}</span>
            {isAndroid && playing && visualizerBlocked && (
              <button className="text-btn" onClick={retryVisualizer}>
                RETRY
              </button>
            )}
          </div>
        </section>
      )}

      {tab === 'Palette' && (
        <PaletteCreator
          activeColors={activeColors}
          activePaletteId={activePaletteId}
          palettes={allPalettes}
          applyToAll={applyToAll}
          onToggleApplyToAll={handleToggleApplyToAll}
          onUpdateLiveColors={handleUpdateLiveColors}
          onSelectPalette={handleSelectPalette}
          onSavePalette={handleSavePalette}
          onDeletePalette={handleDeletePalette}
        />
      )}

      {tab === 'Settings' && (
        <section className="page-section settings-page">
          <div className="page-title">
            <span className="eyebrow">AUDIX 2.0</span>
            <h1>Settings</h1>
            <p>Audio, visualization and app information.</p>
          </div>

          <section className="settings-group">
            <h2>Audio & visualization</h2>
            <label className="settings-row">
              <span>Master volume</span>
              <output>{Math.round(volume * 100)}%</output>
            </label>
            <label className="settings-row">
              <span>Visualizer sensitivity</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.02"
                value={visualizerSensitivity}
                onChange={event => setVisualizerSensitivity(Number(event.target.value))}
              />
              <output>{visualizerSensitivity.toFixed(2)}</output>
            </label>
            <p className="settings-hint">
              Speed, pitch, Equalizer, BassBoost and Reverb remain connected to the native MediaPlayer.
            </p>
          </section>

          <section className="settings-group">
            <h2>App information</h2>
            <div className="settings-row"><span>Application</span><output>AUDIX 2.0</output></div>
            <div className="settings-row"><span>Version</span><output>0.1.0</output></div>
            <div className="settings-row"><span>Engine</span><output>Android MediaPlayer</output></div>
            <div className="settings-row"><span>Platform</span><output>{isAndroid ? 'Android / Capacitor' : 'Web preview'}</output></div>
          </section>

          <section className="settings-group">
            <h2>Developer & support</h2>
            <a className="settings-link" href="mailto:M.SAKIR5473@GMAIL.COM">
              Contact developer · M.SAKIR5473@GMAIL.COM
            </a>
            <div className="settings-row"><span>Support / donation</span><output>UPI</output></div>
            <code className="settings-upi">7302343402@PTYES</code>
            <p className="settings-hint">
              Donations are optional. No donation is claimed or processed here.
            </p>
          </section>
        </section>
      )}

      <nav className="bottom-nav">
        {([
          { name: 'Home', icon: Home },
          { name: 'Library', icon: Library },
          { name: 'Effects', icon: SlidersHorizontal },
          { name: 'Visuals', icon: AudioWaveform },
          { name: 'Palette', icon: Palette },
          { name: 'Settings', icon: Settings }
        ] as const).map(({ name, icon: Icon }) => (
          <button
            key={name}
            onClick={() => setTab(name)}
            className={tab === name ? 'nav-active' : ''}
          >
            <Icon size={19} />
            <small>{name}</small>
          </button>
        ))}
      </nav>

      <div className="phase-note">
        AUDIX • LOCAL STUDIO PLAYER
      </div>

      {studioOpen && (
        <VisualizerStudio
          current={current}
          playing={playing}
          activeColors={activeColors}
          frame={analyzerRef.current.frame}
          sensitivity={visualizerSensitivity}
          onSensitivityChange={value => setVisualizerSensitivity(value)}
          onTogglePlayback={() => void togglePlayback()}
          onExit={() => setStudioOpen(false)}
        />
      )}
    </main>
  );
}
