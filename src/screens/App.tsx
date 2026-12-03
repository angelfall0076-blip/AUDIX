import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  AudioLines, AudioWaveform, Disc3, Heart, Home, Library, Music2, Pause,
  Play, RefreshCw, Search, SkipBack, SkipForward, SlidersHorizontal,
  Sparkles, Volume2, WandSparkles
} from 'lucide-react';

type Tab = 'Home' | 'Library' | 'Effects' | 'Visuals';
type Song = { id: number; title: string; artist: string; album: string; duration: number; uri: string };
type PlayerState = { uri: string; playing: boolean; position: number; duration: number };
interface AudixAudioPlugin {
  listSongs(): Promise<{ songs: Song[] }>;
  play(options: { uri: string }): Promise<{ playing: boolean; duration: number }>;
  pause(): Promise<{ playing: boolean }>;
  resume(): Promise<{ playing: boolean }>;
  seek(options: { position: number }): Promise<void>;
  setSpeed(options: { speed: number }): Promise<void>;
  stop(): Promise<void>;
  getPlaybackState(): Promise<PlayerState>;
}
const AudixAudio = registerPlugin<AudixAudioPlugin>('AudixAudio');
const effects = ['Reverb', 'Hall Effect', 'Echo', 'Clear Vocals', 'Big House', 'Deep Clear', 'Lo-Fi', 'Air Light', 'FM Effect', 'Bass Mic', 'Sweet'];
const formatTime = (ms: number) => {
  const seconds = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

export default function App() {
  const [tab, setTab] = useState<Tab>('Home');
  const [songs, setSongs] = useState<Song[]>([]);
  const [current, setCurrent] = useState<Song | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [activeEffect, setActiveEffect] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('Scan your device to find music stored on your phone.');
  const isAndroid = Capacitor.getPlatform() === 'android';

  const scanMusic = async () => {
    if (!isAndroid) {
      setMessage('Local device music scanning is available in the Android app.');
      return;
    }
    setLoading(true);
    setMessage('Requesting audio permission and scanning your music…');
    try {
      const result = await AudixAudio.listSongs();
      setSongs(result.songs ?? []);
      setMessage(result.songs?.length ? `Found ${result.songs.length} audio tracks on your device.` : 'No music files found. Add audio files to your phone and scan again.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not access device music. Please allow audio permission.');
    } finally {
      setLoading(false);
    }
  };

  const playSong = async (song: Song) => {
    try {
      setCurrent(song);
      const result = await AudixAudio.play({ uri: song.uri });
      setPlaying(result.playing);
      setDuration(result.duration || song.duration || 0);
      setPosition(0);
      setTab('Home');
      if (speed !== 1) await AudixAudio.setSpeed({ speed });
    } catch (error) {
      setPlaying(false);
      setMessage(error instanceof Error ? error.message : 'Unable to play this track.');
    }
  };

  const togglePlayback = async () => {
    if (!current) {
      setTab('Library');
      if (!songs.length) await scanMusic();
      return;
    }
    try {
      const state = playing ? await AudixAudio.pause() : await AudixAudio.resume();
      setPlaying(state.playing);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Playback control failed.');
    }
  };

  const playRelative = (direction: number) => {
    if (!songs.length) return;
    const index = current ? songs.findIndex(song => song.id === current.id) : -1;
    const next = (index + direction + songs.length) % songs.length;
    void playSong(songs[next]);
  };

  useEffect(() => {
    if (!isAndroid || !current) return;
    const timer = window.setInterval(async () => {
      try {
        const state = await AudixAudio.getPlaybackState();
        setPosition(state.position);
        setDuration(state.duration || current.duration);
        setPlaying(state.playing);
        if (!state.playing && state.duration > 0 && state.position >= state.duration - 500) {
          const index = songs.findIndex(song => song.id === current.id);
          if (index >= 0 && index < songs.length - 1) void playSong(songs[index + 1]);
        }
      } catch { /* Ignore transient polling errors. */ }
    }, 700);
    return () => window.clearInterval(timer);
  }, [isAndroid, current?.id, songs]);

  const filteredSongs = useMemo(() => {
    const query = search.trim().toLowerCase();
    return songs.filter(song => !query || `${song.title} ${song.artist} ${song.album}`.toLowerCase().includes(query));
  }, [songs, search]);

  const changeSpeed = async (value: number) => {
    setSpeed(value);
    if (current) {
      try { await AudixAudio.setSpeed({ speed: value }); }
      catch (error) { setMessage(error instanceof Error ? error.message : 'Speed change failed.'); }
    }
  };

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><AudioWaveform size={22}/></div><div><b>AUDIX</b><small>MUSIC, REIMAGINED</small></div></div>
      <button className="icon-btn" onClick={() => setTab('Library')} aria-label="Search music"><Search size={19}/></button>
    </header>

    {tab === 'Home' && <>
      <section className="welcome"><div><span className="eyebrow">YOUR PERSONAL AUDIO STUDIO</span><h1>Feel every<br/><em>frequency.</em></h1><p>Your music. Your speed. Your sound.</p></div><div className="orb"><AudioLines size={46}/><span/></div></section>
      <section className="now-card">
        <div className="section-head"><span>NOW PLAYING</span><span className="live-dot">LOCAL PLAYER</span></div>
        <div className="track-row"><div className="art"><Disc3 size={43}/><i/></div><div className="track-info"><b>{current?.title ?? 'No track selected'}</b><small>{current?.artist || 'Choose music from your device'}</small></div><button className="heart-btn" aria-label="Favourite"><Heart size={19}/></button></div>
        <input className="seek" aria-label="Seek track" type="range" min="0" max={Math.max(duration, 1)} value={Math.min(position, duration || 0)} onChange={e => { const p = Number(e.target.value); setPosition(p); void AudixAudio.seek({ position: p }); }} />
        <div className="time-row"><small>{formatTime(position)}</small><small>{formatTime(duration)}</small></div>
        <div className="transport"><button onClick={() => playRelative(-1)} aria-label="Previous"><SkipBack/></button><button className="play" onClick={() => void togglePlayback()} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause fill="currentColor"/> : <Play fill="currentColor"/>}</button><button onClick={() => playRelative(1)} aria-label="Next"><SkipForward/></button></div>
        <div className="note">{current ? (playing ? 'Playing from your phone' : 'Playback paused') : 'Choose a song from Library to start listening.'}</div>
      </section>
      <section className="speed-card">
        <div className="section-head"><span><SlidersHorizontal size={15}/> SPEED CONTROL</span><strong>{speed.toFixed(2)}×</strong></div>
        <input aria-label="Playback speed" type="range" min="0.25" max="4" step="0.01" value={speed} onChange={e => void changeSpeed(Number(e.target.value))}/>
        <div className="range-labels"><small>0.25× SLOW</small><small>1× NORMAL</small><small>4× FAST</small></div>
        <div className="presets">{[0.5,0.75,1,1.25,1.5,2].map(v => <button className={speed===v?'selected':''} key={v} onClick={() => void changeSpeed(v)}>{v}×</button>)}</div>
      </section>
      <section className="library-teaser"><div className="section-head"><span>YOUR COLLECTION</span><button className="text-btn" onClick={() => setTab('Library')}>OPEN LIBRARY</button></div><div className="empty-library"><div><Library size={25}/></div><b>{songs.length ? `${songs.length} songs found` : 'Your music library is waiting'}</b><small>{message}</small><button className="scan-btn" onClick={() => void scanMusic()} disabled={loading}>{loading ? 'SCANNING…' : 'SCAN DEVICE MUSIC'}</button></div></section>
    </>}

    {tab === 'Library' && <section className="page-section">
      <div className="page-title"><span className="eyebrow">ON THIS DEVICE</span><h1>Your <em>Library.</em></h1><p>Music files stored on your phone.</p></div>
      <button className="scan-btn full" onClick={() => void scanMusic()} disabled={loading}><RefreshCw size={16}/>{loading ? 'SCANNING…' : 'SCAN DEVICE MUSIC'}</button>
      <div className="library-status">{message}</div>
      <input className="search-input" placeholder="Search songs or artists…" value={search} onChange={e => setSearch(e.target.value)}/>
      <div className="song-list">{filteredSongs.map(song => <button key={song.id} className={'song-item '+(current?.id===song.id?'song-active':'')} onClick={() => void playSong(song)}><span className="song-disc"><Music2 size={18}/></span><span className="song-copy"><b>{song.title}</b><small>{song.artist || 'Unknown artist'} · {song.album || 'Unknown album'}</small></span><small className="song-time">{formatTime(song.duration)}</small><Play size={16}/></button>)}</div>
      {!loading && songs.length === 0 && <div className="empty-state"><Library size={32}/><b>No songs loaded yet</b><small>Tap Scan Device Music and allow AUDIX to access audio files.</small></div>}
    </section>}

    {tab === 'Effects' && <section className="page-section">
      <div className="page-title"><span className="eyebrow">SHAPE YOUR SOUND</span><h1>Sound <em>profiles.</em></h1><p>Choose a listening preset.</p></div>
      <div className="effect-grid">{effects.map((effect, i) => <button key={effect} className={'effect '+(activeEffect===effect?'active':'')} onClick={() => setActiveEffect(activeEffect===effect?'':effect)}><span className="effect-icon">{i%3===0?<Sparkles/>:i%3===1?<AudioLines/>:<Volume2/>}</span><b>{effect}</b><small>{activeEffect===effect?'SELECTED':'SELECT PRESET'}</small></button>)}</div>
      <div className="feature-note"><WandSparkles size={18}/><span>Preset selection is available. Audio DSP processing (reverb, EQ and echo) is a later engine upgrade and is not active in this build.</span></div>
    </section>}

    {tab === 'Visuals' && <section className="page-section visual-page">
      <div className="page-title"><span className="eyebrow">SEE YOUR SOUND</span><h1>Audio <em>visuals.</em></h1><p>{current?.title || 'Start a track to bring the visualizer to life.'}</p></div>
      <div className={'visualizer '+(playing?'visualizer-playing':'')}>{Array.from({length: thirtyTwo}, (_, i) => <i key={i} style={{'--bar': `${18 + ((i*17)%65)}%`, '--delay': `${(i%9)*0.08}s`} as CSSProperties}/>)}</div>
      <div className="visual-caption">{playing ? 'PLAYBACK ACTIVE · ANIMATED VISUAL MODE' : 'VISUAL PREVIEW · START PLAYBACK'}</div>
      <div className="feature-note"><AudioWaveform size={18}/><span>This is an animated visual preview. Live frequency-reactive visualisation requires audio-spectrum integration in a later phase.</span></div>
    </section>}

    <nav className="bottom-nav">{([{name:'Home',icon:Home},{name:'Library',icon:Library},{name:'Effects',icon:SlidersHorizontal},{name:'Visuals',icon:AudioWaveform}] as const).map(({name,icon:Icon}) => <button key={name} onClick={() => setTab(name)} className={tab===name?'nav-active':''}><Icon size={19}/><small>{name}</small></button>)}</nav>
    <div className="phase-note">AUDIX • PHASE 2 LOCAL PLAYER</div>
  </main>;
}

const thirtyTwo = 32;
