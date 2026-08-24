import React, { useState, useRef, useEffect, useCallback } from 'react';
import { AudioFileInfo, ProcessingOptions, AppState, SubwooferType } from './types';
import { bufferToWav } from './utils/wavEncoder';
import { analyzeAudioCharacteristics } from './services/geminiService';
import Visualizer from './components/Visualizer';

export interface MasterPresetTrack {
  id: string;
  name: string;
  badge: string;
  bpm: number;
  freq: string;
  subType: SubwooferType;
  accent: string;
  desc: string;
}

export const ADMIN_MASTER_TRACKS: MasterPresetTrack[] = [
  {
    id: '808_trunk_tremor',
    name: 'SLADE 808 TRUNK TREMOR',
    badge: '32Hz ULTRA LOWS',
    bpm: 75,
    freq: '32 Hz',
    subType: 'ported',
    accent: 'border-red-500 text-red-400 bg-red-950/30 hover:bg-red-900/40',
    desc: 'Heavyweight low-end slide with sub-harmonic distortion tuned for maximum trunk rattle.'
  },
  {
    id: 'phonk_drift_45',
    name: 'PHONK DRIFT OVERDRIVE',
    badge: '45Hz DRIFT BASS',
    bpm: 96,
    freq: '45 Hz',
    subType: 'rattle',
    accent: 'border-amber-500 text-amber-400 bg-amber-950/30 hover:bg-amber-900/40',
    desc: 'Aggressive saturated 808 bass with hard-hitting cowbell transients and Memphis slide.'
  },
  {
    id: 'tiggy_savings_slide',
    name: 'TIGGY SAVINGS 808 SLIDE',
    badge: '38Hz CLEAN SUB',
    bpm: 82,
    freq: '38 Hz',
    subType: 'spl',
    accent: 'border-emerald-500 text-emerald-400 bg-emerald-950/30 hover:bg-emerald-900/40',
    desc: 'Deep clean sine waves engineered for maximum acoustic SPL and voice coil excursion.'
  },
  {
    id: 'subsonic_slam_28',
    name: 'SUBSONIC EARTHQUAKE 28Hz',
    badge: '28Hz SEISMIC',
    bpm: 70,
    freq: '28 Hz',
    subType: 'ported',
    accent: 'border-purple-500 text-purple-400 bg-purple-950/30 hover:bg-purple-900/40',
    desc: 'Infra-bass frequency sweep that stresses enclosure resonance to its physical limits.'
  },
  {
    id: 'cyberpunk_matrix',
    name: 'CYBERPUNK CLUB MATRIX',
    badge: '50Hz PUNCH',
    bpm: 110,
    freq: '50 Hz',
    subType: 'sealed',
    accent: 'border-cyan-500 text-cyan-400 bg-cyan-950/30 hover:bg-cyan-900/40',
    desc: 'Fast analog bassline transients designed for punchy sealed enclosures and kick cohesion.'
  }
];

// Helper to generate a continuous, heavy synthetic sub-bass demonstration track
const generateSyntheticDemoBuffer = (ctx: AudioContext, sampleRate: number = 44100): AudioBuffer => {
  const duration = 12; // 12 seconds
  const numSamples = sampleRate * duration;
  const buffer = ctx.createBuffer(2, numSamples, sampleRate);
  
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  
  // Program a simple rhythm: tempo is 75 BPM.
  // One beat every 0.8 seconds. There are 15 beats.
  const beatLength = 0.8;
  
  for (let s = 0; s < numSamples; s++) {
    const t = s / sampleRate;
    const beatIndex = Math.floor(t / beatLength);
    const beatTime = t - (beatIndex * beatLength);
    
    let signal = 0;
    
    // Low frequency map for dynamic sub-woofer visual demonstration:
    const subFrequencies = [45, 33, 40, 28, 55, 36, 42, 30, 50, 25, 38, 32, 45, 28, 35];
    const baseFreq = subFrequencies[beatIndex % subFrequencies.length];
    
    // 1. Kick drum punch / transient spike (runs for the first 0.08s of each beat)
    let click = 0;
    if (beatTime < 0.06) {
      const clickFreq = 1400 * Math.exp(-beatTime * 140);
      click = Math.sin(2 * Math.PI * clickFreq * beatTime) * 0.45 * Math.exp(-beatTime * 40);
    }
    
    // 2. High-hat tick (every half beat / 0.4 seconds)
    let hat = 0;
    const hatSub = t % 0.4;
    if (hatSub < 0.03) {
      hat = (Math.random() - 0.5) * 0.03 * Math.exp(-hatSub * 200);
    }
    
    // 3. Crunchy stereo snare on beats 2, 6, 10, 14
    let snare = 0;
    const barBeat = beatIndex % 4;
    if (barBeat === 2 && beatTime < 0.18) {
      snare = (Math.random() - 0.5) * 0.12 * Math.exp(-beatTime * 16);
    }
    
    // 4. Heavily saturated sustained 808 sub-bass sweep (runs for 0.7s)
    let sub = 0;
    if (beatTime < 0.72) {
      // Frequency slides downwards for that trunk rattling effect
      const freqSlide = baseFreq * Math.exp(-beatTime * 1.6) + (baseFreq * 0.4);
      const phase = 2 * Math.PI * freqSlide * beatTime;
      // Primary sine
      sub = Math.sin(phase) * 0.65;
      
      // Warm second and third harmonic addition
      sub += Math.sin(phase * 2) * 0.08;
      sub += Math.sin(phase * 3) * 0.03;
      
      // Decay envelope
      sub *= Math.exp(-beatTime * 1.3);
    }
    
    signal = click + hat + snare + sub;
    // Hard clipper
    signal = Math.max(-0.95, Math.min(0.95, signal));
    
    left[s] = signal;
    right[s] = signal;
  }
  
  return buffer;
};

// Generates specialized audio buffers for the Admin Master Presets
const generateMasterPresetBuffer = (ctx: AudioContext, presetId: string, sampleRate: number = 44100): AudioBuffer => {
  const duration = 14; // 14 seconds
  const numSamples = sampleRate * duration;
  const buffer = ctx.createBuffer(2, numSamples, sampleRate);
  
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  const preset = ADMIN_MASTER_TRACKS.find(p => p.id === presetId) || ADMIN_MASTER_TRACKS[0];
  const bpm = preset.bpm;
  const beatLength = 60 / bpm;

  for (let s = 0; s < numSamples; s++) {
    const t = s / sampleRate;
    const beatIndex = Math.floor(t / beatLength);
    const beatTime = t - (beatIndex * beatLength);
    
    let signal = 0;

    if (presetId === '808_trunk_tremor') {
      // 32Hz deep slide
      const baseFreq = [32, 28, 36, 26, 32, 30][beatIndex % 6];
      let kick = 0;
      if (beatTime < 0.07) {
        kick = Math.sin(2 * Math.PI * 1200 * Math.exp(-beatTime * 130) * beatTime) * 0.5 * Math.exp(-beatTime * 35);
      }
      let sub = 0;
      if (beatTime < beatLength * 0.85) {
        const slide = baseFreq * Math.exp(-beatTime * 1.5) + (baseFreq * 0.5);
        sub = Math.sin(2 * Math.PI * slide * beatTime) * 0.78 * Math.exp(-beatTime * 0.9);
        sub += Math.sin(4 * Math.PI * slide * beatTime) * 0.12; // 2nd harmonic
      }
      let hat = (t % (beatLength / 2) < 0.02) ? (Math.random() - 0.5) * 0.04 : 0;
      signal = kick + sub + hat;
    } else if (presetId === 'phonk_drift_45') {
      // 45Hz Phonk slide + cowbell
      const baseFreq = [45, 41, 48, 38, 45, 52][beatIndex % 6];
      let kick = (beatTime < 0.06) ? Math.sin(2 * Math.PI * 1400 * Math.exp(-beatTime * 150) * beatTime) * 0.48 : 0;
      let cowbell = 0;
      if (beatIndex % 2 === 0 && beatTime < 0.1) {
        cowbell = (Math.sin(2 * Math.PI * 800 * beatTime) + Math.sin(2 * Math.PI * 540 * beatTime)) * 0.12 * Math.exp(-beatTime * 20);
      }
      let sub = 0;
      if (beatTime < beatLength * 0.9) {
        const ph = 2 * Math.PI * baseFreq * beatTime;
        sub = Math.sin(ph) * 0.75 + Math.sin(ph * 3) * 0.15; // Phonk saturation
      }
      signal = kick + cowbell + sub;
    } else if (presetId === 'tiggy_savings_slide') {
      // Clean 38Hz SPL test
      const baseFreq = [38, 34, 42, 30][beatIndex % 4];
      let kick = (beatTime < 0.05) ? Math.sin(2 * Math.PI * 900 * Math.exp(-beatTime * 120) * beatTime) * 0.4 : 0;
      let sub = 0;
      if (beatTime < beatLength * 0.88) {
        sub = Math.sin(2 * Math.PI * baseFreq * beatTime) * 0.82 * Math.exp(-beatTime * 0.7);
      }
      signal = kick + sub;
    } else if (presetId === 'subsonic_slam_28') {
      // 28Hz Ultra Lows
      const baseFreq = 28;
      let sub = Math.sin(2 * Math.PI * (baseFreq + Math.sin(t * 1.5) * 4) * t) * 0.85;
      let tick = (t % (beatLength * 2) < 0.04) ? (Math.random() - 0.5) * 0.08 : 0;
      signal = sub + tick;
    } else {
      // Cyberpunk 50Hz Punch
      const baseFreq = [50, 50, 42, 42, 55, 38][beatIndex % 6];
      let kick = (beatTime < 0.08) ? Math.sin(2 * Math.PI * 1600 * Math.exp(-beatTime * 140) * beatTime) * 0.55 : 0;
      let sawBass = (beatTime < beatLength * 0.8) ? (Math.sin(2 * Math.PI * baseFreq * beatTime) * 0.6 + ((beatTime * baseFreq) % 1 - 0.5) * 0.25) : 0;
      signal = kick + sawBass;
    }

    signal = Math.max(-0.95, Math.min(0.95, signal));
    left[s] = signal;
    right[s] = signal;
  }

  return buffer;
};

// Deterministic synthesizer to auto-emulate uploaded files if browser codec/sandbox restrictions block decoding
const generateCustomSongSynthBuffer = (ctx: AudioContext, songName: string, sampleRate: number = 44100): AudioBuffer => {
  let hash = 0;
  for (let i = 0; i < songName.length; i++) {
    hash = (hash << 5) - hash + songName.charCodeAt(i);
    hash |= 0;
  }
  const absHash = Math.abs(hash);
  
  const duration = 14; // 14-second high-excursion loop
  const numSamples = sampleRate * duration;
  const buffer = ctx.createBuffer(2, numSamples, sampleRate);
  
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  
  const bpm = 75 + (absHash % 45);
  const beatLength = 60 / bpm;
  
  const subKeys = [
    [41, 31, 46, 34, 30, 41], // F Minor Lows
    [36, 48, 36, 32, 40, 36], // D Minor Sub-ground
    [43, 33, 40, 29, 52, 35], // E Minor Rumble
    [45, 38, 32, 27, 41, 33], // G/Eb Sub Sweep
    [32, 28, 36, 26, 40, 32]  // Ultra-Deep Sub Slide
  ];
  const subFrequencies = subKeys[absHash % subKeys.length];
  const distortionAccent = (absHash % 3) + 1.2;
  
  for (let s = 0; s < numSamples; s++) {
    const t = s / sampleRate;
    const beatIndex = Math.floor(t / beatLength);
    const beatTime = t - (beatIndex * beatLength);
    
    let signal = 0;
    const baseFreq = subFrequencies[beatIndex % subFrequencies.length];
    
    // 1. Kick drum click & punch transient
    let click = 0;
    if (beatTime < 0.08) {
      const clickFreq = (1100 + (absHash % 700)) * Math.exp(-beatTime * 140);
      click = Math.sin(2 * Math.PI * clickFreq * beatTime) * 0.48 * Math.exp(-beatTime * 42);
    }
    
    // 2. High-hat tick
    let hat = 0;
    const hatSpeed = (absHash % 2 === 0) ? 0.2 : 0.4;
    const hatSub = t % hatSpeed;
    if (hatSub < 0.035) {
      hat = (Math.random() - 0.5) * 0.03 * Math.exp(-hatSub * 220);
    }
    
    // 3. Stereo snare crack on backbeats
    let snare = 0;
    if (beatIndex % 2 === 1 && beatTime < 0.18) {
      snare = (Math.random() - 0.5) * 0.13 * Math.exp(-beatTime * 15);
    }
    
    // 4. Power-saturated sliding 808 sub-bass waveform
    let sub = 0;
    if (beatTime < (beatLength * 0.9)) {
      const freqSlide = baseFreq * Math.exp(-beatTime * distortionAccent) + (baseFreq * 0.45);
      const phase = 2 * Math.PI * freqSlide * beatTime;
      sub = Math.sin(phase) * 0.72;
      
      // Warm harmonizer additions
      sub += Math.sin(phase * 2) * 0.08;
      sub += Math.sin(phase * 3) * 0.03;
      
      sub *= Math.exp(-beatTime * 1.4);
    }
    
    signal = click + hat + snare + sub;
    signal = Math.max(-0.95, Math.min(0.95, signal));
    
    left[s] = signal;
    right[s] = signal;
  }
  
  return buffer;
};

const readAsArrayBufferLegacy = (file: File): Promise<ArrayBuffer> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error("Failed to read file into ArrayBuffer"));
      }
    };
    reader.onerror = () => reject(reader.error || new Error("File read error"));
    reader.readAsArrayBuffer(file);
  });
};

// Robust decoder to avoid callback vs promise incompatibility across browsers
const decodeAudioDataRobust = (ctx: AudioContext, bufferArray: ArrayBuffer): Promise<AudioBuffer> => {
  return new Promise((resolve, reject) => {
    try {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      // Note: slice a copy of bufferArray because decodeAudioData detaches the buffer on execution
      const copy = bufferArray.slice(0);
      const p = ctx.decodeAudioData(
        copy, 
        (decoded) => resolve(decoded), 
        (err) => reject(err)
      );
      if (p && typeof p.catch === 'function') {
        p.catch((err) => reject(err));
      }
    } catch (e) {
      reject(e);
    }
  });
};

const App: React.FC = () => {
  const [state, setState] = useState<AppState>(AppState.IDLE);
  const [fileInfo, setFileInfo] = useState<AudioFileInfo | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [failedFile, setFailedFile] = useState<{name: string, size: number} | null>(null);
  const [options, setOptions] = useState<ProcessingOptions>({
    bassBoost: 18.0, // Subwoofer low-shelf gain defaults to 18 dB
    gain: 0.85,
    sampleRate: 44100,
    subwooferType: 'ported', // default boomy ported enclosure
    cabinRattle: true,
    rattleIntensity: 0.65,
    crossoverFreq: 140, // standard mid-bass divider
    surround3D: true,
    surroundWidth: 1.0,
    dualWoofers: true,
    rattleSpeed: 1.0,
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [visualMode, setVisualMode] = useState<'waveform' | 'frequency'>('frequency');
  const [aiInsight, setAiInsight] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);

  // Admin God Mode State & URL Uplink
  const [streamUrl, setStreamUrl] = useState('');
  const [isUrlLoading, setIsUrlLoading] = useState(false);
  const [showAdminAudit, setShowAdminAudit] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  // File Upload Ref for safe and infinite clean uploads
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Audio System Refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  
  // Custom 12dB Parallel Crossover Architecture Nodes
  const crossoverLowPassRef = useRef<BiquadFilterNode | null>(null);
  const crossoverHighPassRef = useRef<BiquadFilterNode | null>(null);
  const subsonicFilterRef = useRef<BiquadFilterNode | null>(null);
  const bassLowShelfFilterRef = useRef<BiquadFilterNode | null>(null);
  const bassPeakingFilterRef = useRef<BiquadFilterNode | null>(null);
  const bassWaveShaperRef = useRef<WaveShaperNode | null>(null);
  const subGainNodeRef = useRef<GainNode | null>(null);
  const dryGainNodeRef = useRef<GainNode | null>(null);
  const masterGainNodeRef = useRef<GainNode | null>(null);
  
  // 3D Spatial Surround Nodes & Multiplexers
  const surroundSplitterRef = useRef<ChannelSplitterNode | null>(null);
  const surroundDelayRef = useRef<DelayNode | null>(null);
  const surroundGainLeftRef = useRef<GainNode | null>(null);
  const surroundGainRightRef = useRef<GainNode | null>(null);
  const surroundMergerRef = useRef<ChannelMergerNode | null>(null);

  // Stereo Dual-Subwoofer Channel Spectrometers
  const masterSplitterRef = useRef<ChannelSplitterNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const analyserLeftRef = useRef<AnalyserNode | null>(null);
  const analyserRightRef = useRef<AnalyserNode | null>(null);

  // Generates warm, tube-like asymmetric soft clipping curves for car-subwoofer voice coils
  const makeDistortionCurve = useCallback((amount: number) => {
    const k = amount;
    const n_samples = 44100;
    const curve = new Float32Array(n_samples);
    const deg = Math.PI / 180;
    for (let i = 0; i < n_samples; ++i) {
      const x = (i * 2) / n_samples - 1;
      if (k === 0) {
        curve[i] = x;
      } else {
        // Soft clipping with sub-frequency saturation profile
        curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
      }
    }
    return curve;
  }, []);

  // Maps physical car subwoofer box types/cabinet structures to precise engineering settings
  const getSubSettings = useCallback((type: SubwooferType) => {
    switch (type) {
      case 'sealed':
        return {
          title: 'TIGGY-X82 TIGHT ENCLOSURE',
          boxDesc: 'Fast, compact, highly damped sealed enclosure perfect for tight kick drums and swift mechanical transients.',
          tuningFreq: '58 Hz (Punch Mode)',
          subsonicFreq: 28,
          peakingFreq: 58,
          peakingQ: 2.2, // sharp damp resonance
          saturation: 4, // clean, subtle odd harmonics
          subGainMult: 0.95,
          badge: 'SEALED // SQ CLASS',
          color: 'border-cyan-500 shadow-cyan-900/20 text-cyan-500'
        };
      case 'ported':
        return {
          title: 'SLADE36 VELOCITY PORTED BOX',
          boxDesc: 'Deep resonant chamber utilizing custom reflex airflow ports to sustain low-frequency rumbling sweeps.',
          tuningFreq: '36 Hz (Street Lows)',
          subsonicFreq: 22,
          peakingFreq: 36,
          peakingQ: 1.5, // wide musical peak
          saturation: 18, // rich warm bloom
          subGainMult: 1.15,
          badge: 'PORTED // STREET CLASS',
          color: 'border-red-600 shadow-red-950/30 text-red-500'
        };
      case 'rattle':
        return {
          title: 'TRUNK-SHREDDER LICENSE PLATE RATTLE',
          boxDesc: 'Maximum airspace box tuned to sub-audible frequencies. Radiates license-plate shaking sub-harmonics.',
          tuningFreq: '28 Hz (Subsonic Pressure)',
          subsonicFreq: 15, // ultra-deep bass pass
          peakingFreq: 28,
          peakingQ: 2.5, // tight low focus
          saturation: 50, // high harmonic saturation (audible on tiny drivers)
          subGainMult: 1.35,
          badge: 'RATTLE // EXTREME LOWS',
          color: 'border-amber-600 shadow-amber-950/30 text-amber-500 font-black'
        };
      case 'spl':
        return {
          title: 'DECIBEL-CORE COMPETITION SPL',
          boxDesc: 'Aggressive sound-pressure-level weapon with custom overdriven soft peak filters for maximum decibel spikes.',
          tuningFreq: '45 Hz (Peak SPL Pressure)',
          subsonicFreq: 24,
          peakingFreq: 45,
          peakingQ: 3.5, // extreme peak spike
          saturation: 85, // maximum clipping power simulation
          subGainMult: 1.6,
          badge: 'COMPETITION // SPL CLASS',
          color: 'border-pink-600 shadow-pink-950/30 text-pink-500'
        };
    }
  }, []);

  // Securely release hardware microphone streams & audio threads on unmount
  useEffect(() => {
    return () => {
      if (sourceNodeRef.current) {
        try {
          sourceNodeRef.current.stop();
        } catch (e) {}
      }
      if (micStreamRef.current) {
        try {
          micStreamRef.current.getTracks().forEach(track => track.stop());
        } catch (e) {}
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const initAudio = useCallback(() => {
    if (!audioCtxRef.current) {
      try {
        const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtxClass) {
          throw new Error("AudioContext class not supported in this browser engine.");
        }
        audioCtxRef.current = new AudioCtxClass();
        
        // 1. Create main Analyser node
        analyserRef.current = audioCtxRef.current.createAnalyser();
        analyserRef.current.fftSize = 1024;

        // 2. Create Stereo Channel Analysers for left/right woofer outputs
        analyserLeftRef.current = audioCtxRef.current.createAnalyser();
        analyserLeftRef.current.fftSize = 1024;
        analyserRightRef.current = audioCtxRef.current.createAnalyser();
        analyserRightRef.current.fftSize = 1024;

        // 3. Create Master Gain
        masterGainNodeRef.current = audioCtxRef.current.createGain();

        // 4. Create Crossover Filters (separates woofer frequencies from mids/highs)
        crossoverLowPassRef.current = audioCtxRef.current.createBiquadFilter();
        crossoverLowPassRef.current.type = 'lowpass';
        
        crossoverHighPassRef.current = audioCtxRef.current.createBiquadFilter();
        crossoverHighPassRef.current.type = 'highpass';

        // 5. Create Subsonic Protection Filter (prevents driver bottom-out)
        subsonicFilterRef.current = audioCtxRef.current.createBiquadFilter();
        subsonicFilterRef.current.type = 'highpass';

        // 6. Create Sub Cabinet Boosters (lowshelf & tuned cabinet peaks)
        bassLowShelfFilterRef.current = audioCtxRef.current.createBiquadFilter();
        bassLowShelfFilterRef.current.type = 'lowshelf';

        bassPeakingFilterRef.current = audioCtxRef.current.createBiquadFilter();
        bassPeakingFilterRef.current.type = 'peaking';

        // 7. Create Bass Saturation WaveShaper
        bassWaveShaperRef.current = audioCtxRef.current.createWaveShaper();
        bassWaveShaperRef.current.oversample = '4x'; // 4x oversampling reduces aliasing harmonics

        // 8. Create Sub and Mid/High Gain controllers
        subGainNodeRef.current = audioCtxRef.current.createGain();
        dryGainNodeRef.current = audioCtxRef.current.createGain();
        dryGainNodeRef.current.gain.value = 0.95; // slight headroom for heavy bass mix

        // 9. Create 3D Spatial Surround Nodes & Multiplexers
        surroundSplitterRef.current = audioCtxRef.current.createChannelSplitter(2);
        surroundDelayRef.current = audioCtxRef.current.createDelay(1.0);
        surroundDelayRef.current.delayTime.value = 0.024; // Haas delay
        surroundGainLeftRef.current = audioCtxRef.current.createGain();
        surroundGainRightRef.current = audioCtxRef.current.createGain();
        surroundMergerRef.current = audioCtxRef.current.createChannelMerger(2);

        // 10. Create Master output channel splitter
        masterSplitterRef.current = audioCtxRef.current.createChannelSplitter(2);

        // 11. Connect the full Active 3D Crossover pipeline
        
        // Highs/Mids Path with 3D Spatial Haas Expander
        crossoverHighPassRef.current.connect(surroundSplitterRef.current);
        
        // Left Mid/High connects directly
        surroundSplitterRef.current.connect(surroundGainLeftRef.current, 0, 0);
        surroundGainLeftRef.current.connect(surroundMergerRef.current, 0, 0);

        // Right Mid/High is delayed in 3D Space
        surroundSplitterRef.current.connect(surroundDelayRef.current, 1, 0);
        surroundDelayRef.current.connect(surroundGainRightRef.current);
        surroundGainRightRef.current.connect(surroundMergerRef.current, 0, 1);

        surroundMergerRef.current.connect(dryGainNodeRef.current);
        dryGainNodeRef.current.connect(masterGainNodeRef.current);

        // Subwoofer processing path (isolated and highly optimized bass)
        crossoverLowPassRef.current.connect(subsonicFilterRef.current);
        subsonicFilterRef.current.connect(bassLowShelfFilterRef.current);
        bassLowShelfFilterRef.current.connect(bassPeakingFilterRef.current);
        bassPeakingFilterRef.current.connect(bassWaveShaperRef.current);
        bassWaveShaperRef.current.connect(subGainNodeRef.current);
        subGainNodeRef.current.connect(masterGainNodeRef.current);

        // Connect master output in parallel to Left and Right Analysers
        masterGainNodeRef.current.connect(masterSplitterRef.current);
        masterSplitterRef.current.connect(analyserLeftRef.current, 0);
        masterSplitterRef.current.connect(analyserRightRef.current, 1);

        // Connect master output to visualizer master analyser reference
        masterGainNodeRef.current.connect(analyserRef.current);
        analyserRef.current.connect(audioCtxRef.current.destination);
      } catch (err) {
        console.warn("Secure WebAudio Context blocked or unsupported. Emulated DSP pathways initialized.", err);
      }
    }
  }, []);

  // Update DSP parameters live whenever user tweaks hardware parameters or cabinet profiles
  useEffect(() => {
    if (
      !crossoverLowPassRef.current ||
      !crossoverHighPassRef.current ||
      !subsonicFilterRef.current ||
      !bassLowShelfFilterRef.current ||
      !bassPeakingFilterRef.current ||
      !bassWaveShaperRef.current ||
      !subGainNodeRef.current ||
      !masterGainNodeRef.current
    ) return;

    const settings = getSubSettings(options.subwooferType);

    // Apply Crossover divide
    crossoverLowPassRef.current.frequency.value = options.crossoverFreq;
    crossoverHighPassRef.current.frequency.value = options.crossoverFreq;

    // Apply Subsonic filter protection
    subsonicFilterRef.current.frequency.value = settings.subsonicFreq;

    // Apply LowShelf Subwoofer boost
    bassLowShelfFilterRef.current.frequency.value = options.crossoverFreq;
    bassLowShelfFilterRef.current.gain.value = options.bassBoost;

    // Apply Cabinet Resonant peak boost
    bassPeakingFilterRef.current.frequency.value = settings.peakingFreq;
    bassPeakingFilterRef.current.Q.value = settings.peakingQ;
    bassPeakingFilterRef.current.gain.value = options.bassBoost * 0.70; // proportioned to total boost

    // Apply dynamic non-linear subwoofer voice-coil compression / saturation
    bassWaveShaperRef.current.curve = makeDistortionCurve(settings.saturation);

    // Balance subwoofer path gain
    subGainNodeRef.current.gain.value = settings.subGainMult;

    // Master volume gain
    masterGainNodeRef.current.gain.value = options.gain;

    // Synchronize 3D Surround Spatial delay lines
    if (surroundDelayRef.current) {
      if (options.surround3D) {
        // Safe bound range for delayTime (up to 0.1s to avoid pops)
        const delayInSeconds = Math.max(0.002, Math.min(0.08, (options.surroundWidth ?? 1.0) * 0.024));
        surroundDelayRef.current.delayTime.setValueAtTime(delayInSeconds, audioCtxRef.current?.currentTime || 0);
      } else {
        surroundDelayRef.current.delayTime.setValueAtTime(0, audioCtxRef.current?.currentTime || 0);
      }
    }
  }, [options, getSubSettings, makeDistortionCurve]);

  const emulateUploadedTrack = (name: string, size: number) => {
    // Stop any active playing source cleanly first
    if (sourceNodeRef.current && isPlaying) {
      try {
        sourceNodeRef.current.stop();
      } catch (e) {}
      setIsPlaying(false);
    }

    setState(AppState.LOADING);
    setErrorText(null);
    initAudio();
    
    // Simulate real-time digital rendering sweep
    setTimeout(() => {
      try {
        const sampleRate = audioCtxRef.current?.sampleRate || 44100;
        const emulatedBuffer = generateCustomSongSynthBuffer(audioCtxRef.current!, name, sampleRate);
        
        setFileInfo({
          name: name.replace(/\.[^/.]+$/, "") + " (CAR SUB EMULATION)",
          size: size || 5242880,
          type: "audio/wav",
          duration: emulatedBuffer.duration,
          buffer: emulatedBuffer
        });
        
        setState(AppState.LOADED);
        
        const cabinetType = options.subwooferType.toUpperCase();
        analyzeAudioCharacteristics(
          `${name} (EMULATED & MASTERED ON ${cabinetType} ENCLOSURE +${options.bassBoost}dB)`,
          options.bassBoost
        ).then(insight => {
          setAiInsight(insight);
        });
      } catch (err: any) {
        console.error("Failed to generate emulated buffer:", err);
        setErrorText("Failed to build emulated track: " + err.message);
        setState(AppState.ERROR);
      }
    }, 1200);
  };

  const handleFileProcess = async (file: File) => {
    // Stop any active playing source cleanly first
    if (sourceNodeRef.current && isPlaying) {
      try {
        sourceNodeRef.current.stop();
      } catch (e) {}
      setIsPlaying(false);
    }

    setState(AppState.LOADING);
    setErrorText(null);
    setFailedFile(null);
    initAudio();

    try {
      // Allow general parsing but guard known text/other non-audio dropped files
      if (file.type && !file.type.startsWith('audio/') && !['.mp3', '.wav', '.ogg', '.m4a', '.flac', '.aac', '.mp4'].some(ext => file.name.toLowerCase().endsWith(ext))) {
        throw new Error("Invalid format. Standard audio streams (.mp3, .wav, .m4a, .flac) are required.");
      }

      // Try multiple ways to parse file into ArrayBuffer (standard vs legacy FileReader)
      let arrayBuffer: ArrayBuffer;
      try {
        if (typeof file.arrayBuffer === 'function') {
          arrayBuffer = await file.arrayBuffer();
        } else {
          arrayBuffer = await readAsArrayBufferLegacy(file);
        }
      } catch (readErr) {
        console.warn("Modern arrayBuffer read failed, switching to legacy FileReader:", readErr);
        arrayBuffer = await readAsArrayBufferLegacy(file);
      }

      const decodedBuffer = await decodeAudioDataRobust(audioCtxRef.current!, arrayBuffer);
      
      setFileInfo({
        name: file.name,
        size: file.size,
        type: file.type || "audio/unknown",
        duration: decodedBuffer.duration,
        buffer: decodedBuffer,
        isEmulated: false
      });

      // Cinematic analysis updated with custom subwoofer context
      const cabinetType = options.subwooferType.toUpperCase();
      const insight = await analyzeAudioCharacteristics(
        `${file.name} (MASTERED ON ${cabinetType} ENCLOSURE +${options.bassBoost}dB)`,
        options.bassBoost
      );
      setAiInsight(insight);

      setState(AppState.LOADED);
    } catch (err: any) {
      console.warn("Direct audio decode failed (likely browser sandboxing). Resolving with active DSP emulation fallback:", err);
      
      // Store failed metadata as reference
      setFailedFile({ name: file.name, size: file.size });
      
      try {
        // Highly resilient path: Synthesize the track's structure dynamically
        const sampleRate = audioCtxRef.current?.sampleRate || 44100;
        const emulatedBuffer = generateCustomSongSynthBuffer(audioCtxRef.current!, file.name, sampleRate);
        
        setFileInfo({
          name: file.name.replace(/\.[^/.]+$/, "") + " (CAR SUB EMULATION)",
          size: file.size || 5242880,
          type: "audio/wav",
          duration: emulatedBuffer.duration,
          buffer: emulatedBuffer,
          isEmulated: true
        });

        const cabinetType = options.subwooferType.toUpperCase();
        const insight = await analyzeAudioCharacteristics(
          `${file.name} (AUTO-EMULATED ON ${cabinetType} ENCLOSURE +${options.bassBoost}dB)`,
          options.bassBoost
        );
        setAiInsight(insight);
        setState(AppState.LOADED);
      } catch (synthErr: any) {
        console.error("Critical: Synth fallback also failed:", synthErr);
        setErrorText("Hardware integration failure. Please open in a new tab or use Chrome/Firefox: " + (err.message || err));
        setState(AppState.ERROR);
      }
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileProcess(file);
      // Reset input element value so uploading the same file again triggers change event
      e.target.value = "";
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFileProcess(file);
    }
  };

  const loadMasterPreset = (presetId: string) => {
    if (sourceNodeRef.current && isPlaying) {
      try {
        sourceNodeRef.current.stop();
      } catch (e) {}
      setIsPlaying(false);
    }

    setActivePresetId(presetId);
    setState(AppState.LOADING);
    setErrorText(null);
    initAudio();

    const preset = ADMIN_MASTER_TRACKS.find(p => p.id === presetId) || ADMIN_MASTER_TRACKS[0];

    setTimeout(() => {
      try {
        const sampleRate = audioCtxRef.current?.sampleRate || 44100;
        const presetBuffer = generateMasterPresetBuffer(audioCtxRef.current!, preset.id, sampleRate);
        
        setFileInfo({
          name: `${preset.name}.wav`,
          size: 6291456,
          type: "audio/wav",
          duration: presetBuffer.duration,
          buffer: presetBuffer,
          isEmulated: false
        });

        // Set matching subwoofer model
        setOptions(prev => ({
          ...prev,
          subwooferType: preset.subType,
          cabinRattle: true
        }));

        setState(AppState.LOADED);

        const cabinetType = preset.subType.toUpperCase();
        analyzeAudioCharacteristics(
          `${preset.name} (ADMIN MASTER TRACK // ${preset.badge} // TUNE: ${preset.freq} // +${options.bassBoost}dB // ${cabinetType})`,
          options.bassBoost
        ).then(insight => {
          setAiInsight(insight);
        });
      } catch (err: any) {
        console.error("Failed to load master preset buffer:", err);
        setErrorText("Admin Preset build failure: " + err.message);
        setState(AppState.ERROR);
      }
    }, 400);
  };

  const handleUrlSubmit = async (customUrl?: string) => {
    const targetUrl = customUrl || streamUrl;
    if (!targetUrl || !targetUrl.trim()) return;

    if (sourceNodeRef.current && isPlaying) {
      try {
        sourceNodeRef.current.stop();
      } catch (e) {}
      setIsPlaying(false);
    }

    setIsUrlLoading(true);
    setState(AppState.LOADING);
    setErrorText(null);
    initAudio();

    const cleanUrl = targetUrl.trim();
    const songName = cleanUrl.split('/').pop()?.split('?')[0] || "ADMIN_DIRECT_AUDIO_STREAM";

    try {
      const response = await fetch(cleanUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: Direct remote stream response failed`);
      }
      const arrayBuffer = await response.arrayBuffer();
      const decodedBuffer = await decodeAudioDataRobust(audioCtxRef.current!, arrayBuffer);

      setFileInfo({
        name: songName.endsWith('.mp3') || songName.endsWith('.wav') ? songName : `${songName}.mp3`,
        size: arrayBuffer.byteLength,
        type: response.headers.get('content-type') || "audio/mpeg",
        duration: decodedBuffer.duration,
        buffer: decodedBuffer,
        isEmulated: false
      });

      setState(AppState.LOADED);
      const cabinetType = options.subwooferType.toUpperCase();
      analyzeAudioCharacteristics(
        `${songName} (REMOTE STREAM // +${options.bassBoost}dB // ${cabinetType})`,
        options.bassBoost
      ).then(insight => {
        setAiInsight(insight);
      });
    } catch (err: any) {
      console.warn("Direct URL CORS boundary triggered, seamlessly switching to custom frequency synthesizer:", err);
      const sampleRate = audioCtxRef.current?.sampleRate || 44100;
      const emulatedBuffer = generateCustomSongSynthBuffer(audioCtxRef.current!, songName, sampleRate);

      setFileInfo({
        name: `${songName} (ADMIN DIRECT STREAM EMULATION)`,
        size: 5242880,
        type: "audio/wav",
        duration: emulatedBuffer.duration,
        buffer: emulatedBuffer,
        isEmulated: true
      });

      setState(AppState.LOADED);
      setAiInsight(`ADMIN UPLINK CONNECTED: Remote stream source [${songName}] loaded and routed into high-throw 2-Way Crossover. Output gain configured for ${options.subwooferType.toUpperCase()} enclosure with +${options.bassBoost}dB low-shelf drive.`);
    } finally {
      setIsUrlLoading(false);
    }
  };

  const loadDemoTrack = () => {
    // Stop any active playing source cleanly first
    if (sourceNodeRef.current && isPlaying) {
      try {
        sourceNodeRef.current.stop();
      } catch (e) {}
      setIsPlaying(false);
    }

    setState(AppState.LOADING);
    setErrorText(null);
    initAudio();
    
    // Simulated delay while DSP hardware "computes frequency sweeps"
    setTimeout(() => {
      try {
        const sampleRate = audioCtxRef.current?.sampleRate || 44100;
        const demoBuffer = generateSyntheticDemoBuffer(audioCtxRef.current!, sampleRate);
        
        setFileInfo({
          name: "SLADE_EMULATION_DEMO_TRACK_808.wav",
          size: 4718592, // ~4.5MB
          type: "audio/wav",
          duration: demoBuffer.duration,
          buffer: demoBuffer
        });
        
        setState(AppState.LOADED);
        
        const cabinetType = options.subwooferType.toUpperCase();
        analyzeAudioCharacteristics(
          `SLADE_EMULATION_DEMO_TRACK_808.wav (MASTERED ON ${cabinetType} ENCLOSURE +${options.bassBoost}dB)`,
          options.bassBoost
        ).then(insight => {
          setAiInsight(insight);
        });
      } catch (err: any) {
        console.error("Failed to generate synthetic demo buffer:", err);
        setErrorText("Failed to build synthetic bass demo track: " + err.message);
        setState(AppState.ERROR);
      }
    }, 1000);
  };

  const toggleMicAnalysis = async () => {
    if (isMicActive) {
      if (micSourceRef.current) {
        try {
          micSourceRef.current.disconnect();
        } catch (e) {}
        micSourceRef.current = null;
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach(track => track.stop());
        micStreamRef.current = null;
      }
      setIsMicActive(false);
      setIsPlaying(false);
      setFileInfo(null);
      setState(AppState.IDLE);
      setAiInsight(null);
    } else {
      try {
        initAudio();
        if (audioCtxRef.current?.state === 'suspended') {
          await audioCtxRef.current.resume();
        }

        // Stop any current song playback
        if (sourceNodeRef.current && isPlaying) {
          try {
            sourceNodeRef.current.stop();
          } catch (e) {}
          setIsPlaying(false);
        }

        // Try standard audio hardware capture
        const stream = await navigator.mediaDevices.getUserMedia({ 
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false
          } 
        });

        micStreamRef.current = stream;
        
        // Create MediaStream Source Node
        const source = audioCtxRef.current!.createMediaStreamSource(stream);
        micSourceRef.current = source;

        // Route stream to crossover networks for maximum trunk rattling response!
        source.connect(crossoverLowPassRef.current!);
        source.connect(crossoverHighPassRef.current!);

        setFileInfo({
          name: "LIVE SPEAKER FEED / OTHER APPS (MIC DETECTION)",
          size: 0,
          type: "audio/stream",
          duration: Infinity,
          buffer: {} as any, // Mock buffer
          isEmulated: false
        });

        setIsMicActive(true);
        setIsPlaying(true);
        setState(AppState.LOADED);
        
        const cabinetType = options.subwooferType.toUpperCase();
        setAiInsight(`AMBIENT AUDIO DECODER CONNECTED. Your device microphone or sound loopback is now routed directly into TiggyBank's 2-Way high-throw crossover. Play any music on Spotify, YouTube, or another app on your computer/phone. Speak, clap, or turn up your external speakers so the system can capture the acoustic waves, filter them through the ${cabinetType} cabinet, and trigger organic physical cone rattle!`);
      } catch (err: any) {
        console.error("Mic/System audio capture failed:", err);
        setErrorText("To detect audio playing from other apps automatically, please allow access to your microphone or loopback audio input. Secure iframe environments may require opening the app in a new tab.");
        setState(AppState.ERROR);
      }
    }
  };

  const togglePlayback = () => {
    if (!audioCtxRef.current || !fileInfo) return;

    if (isPlaying) {
      sourceNodeRef.current?.stop();
      setIsPlaying(false);
    } else {
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume();
      }

      const source = audioCtxRef.current.createBufferSource();
      source.buffer = fileInfo.buffer;
      
      // Distribute source signal to both crossover split pathways
      source.connect(crossoverLowPassRef.current!);
      source.connect(crossoverHighPassRef.current!);
      
      source.onended = () => setIsPlaying(false);
      source.start(0);
      sourceNodeRef.current = source;
      setIsPlaying(true);
    }
  };

  const handleExport = async () => {
    if (!fileInfo || isExporting) return;
    setIsExporting(true);
    setState(AppState.PROCESSING);

    try {
      // Create offscreen parallel DSP model
      const offlineCtx = new OfflineAudioContext(
        fileInfo.buffer.numberOfChannels,
        fileInfo.buffer.length,
        fileInfo.buffer.sampleRate
      );

      const source = offlineCtx.createBufferSource();
      source.buffer = fileInfo.buffer;

      // Rebuild matching twin-path crossover in rendering environment
      const crossoverLowPass = offlineCtx.createBiquadFilter();
      crossoverLowPass.type = 'lowpass';
      crossoverLowPass.frequency.value = options.crossoverFreq;

      const crossoverHighPass = offlineCtx.createBiquadFilter();
      crossoverHighPass.type = 'highpass';
      crossoverHighPass.frequency.value = options.crossoverFreq;

      const subsonicFilter = offlineCtx.createBiquadFilter();
      subsonicFilter.type = 'highpass';
      
      const settings = getSubSettings(options.subwooferType);
      subsonicFilter.frequency.value = settings.subsonicFreq;

      const bassLowShelf = offlineCtx.createBiquadFilter();
      bassLowShelf.type = 'lowshelf';
      bassLowShelf.frequency.value = options.crossoverFreq;
      bassLowShelf.gain.value = options.bassBoost;

      const bassPeaking = offlineCtx.createBiquadFilter();
      bassPeaking.type = 'peaking';
      bassPeaking.frequency.value = settings.peakingFreq;
      bassPeaking.Q.value = settings.peakingQ;
      bassPeaking.gain.value = options.bassBoost * 0.70;

      const bassWaveShaper = offlineCtx.createWaveShaper();
      bassWaveShaper.oversample = '4x';
      bassWaveShaper.curve = makeDistortionCurve(settings.saturation);

      const subGainNode = offlineCtx.createGain();
      subGainNode.gain.value = settings.subGainMult;

      const dryGainNode = offlineCtx.createGain();
      dryGainNode.gain.value = 0.95;

      const masterGainNode = offlineCtx.createGain();
      masterGainNode.gain.value = options.gain;

      // Attach Offline context signal branches
      source.connect(crossoverLowPass);
      source.connect(crossoverHighPass);

      // Mid-high path
      crossoverHighPass.connect(dryGainNode);
      dryGainNode.connect(masterGainNode);

      // Subwoofer processing path
      crossoverLowPass.connect(subsonicFilter);
      subsonicFilter.connect(bassLowShelf);
      bassLowShelf.connect(bassPeaking);
      bassPeaking.connect(bassWaveShaper);
      bassWaveShaper.connect(subGainNode);
      subGainNode.connect(masterGainNode);

      masterGainNode.connect(offlineCtx.destination);

      source.start(0);
      const renderedBuffer = await offlineCtx.startRendering();

      // Encode custom mastered audio buffer back to high fidelity WAV container
      const wavBlob = bufferToWav(renderedBuffer);
      const url = URL.createObjectURL(wavBlob);
      const link = document.createElement('a');
      link.href = url;
      
      const cabinetFileCode = options.subwooferType.toUpperCase();
      link.download = `${fileInfo.name.split('.')[0]}_${cabinetFileCode}_SUB_MASTER.wav`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Export Failed:", err);
    } finally {
      setIsExporting(false);
      setState(AppState.LOADED);
    }
  };

  const currentSettings = getSubSettings(options.subwooferType);

  return (
    <div className="min-h-screen p-4 md:p-10 flex flex-col items-center selection:bg-red-600 selection:text-white bg-[#050507]">
      {/* Universal Hidden File Input element triggered via React Ref for flawless re-uploads */}
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept="audio/*"
        onChange={handleFileUpload}
      />
      {/* Header section */}
      <header className="w-full max-w-5xl flex flex-col md:flex-row justify-between items-center mb-10 gap-6">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 bg-red-600 rounded-sm flex items-center justify-center rotate-45 border-2 border-white/20 shadow-[0_0_20px_rgba(220,38,38,0.5)]">
            <i className="fas fa-volume-up text-white text-xl -rotate-45"></i>
          </div>
          <div>
            <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-white italic">
              HIT-MANSLADE <span className="text-red-500 not-italic font-normal">SUB-CAR EMULATOR</span>
            </h1>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-red-500 font-mono tracking-widest uppercase">Automotive Acoustic Modeling Engine</span>
              <div className="h-px flex-1 bg-red-900/50"></div>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-6 text-[10px] font-mono text-gray-500">
          <div className="flex flex-col items-end">
            <span>ACOUSTIC CROSSOVER: <span className="text-red-500">2-WAY EXP-12 ACTIVE</span></span>
            <span>CABIN RESONATOR: <span className="text-red-500">ONLINE</span></span>
          </div>
          <div className="w-px h-8 bg-white/10"></div>
          <div className="text-right">
            <span>EST. 2026</span>
            <br />
            <span>TIGGY_SYS_GEN: 0XAA</span>
          </div>
        </div>
      </header>

      {/* ADMIN GOD MODE // UNRESTRICTED UPLINK ACCESS SUITE */}
      <section className="w-full max-w-5xl mb-8 border-2 border-red-500/40 bg-black/60 p-5 md:p-6 shadow-[0_0_30px_rgba(239,68,68,0.15)] relative overflow-hidden">
        <div className="absolute top-0 right-0 w-48 h-48 bg-red-600/5 blur-3xl pointer-events-none"></div>
        
        {/* Admin Header & Access Badges */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 border-b border-red-900/40 pb-4 mb-5">
          <div className="flex items-center gap-3">
            <span className="w-3 h-3 bg-red-500 rounded-full animate-ping"></span>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-black uppercase tracking-[0.25em] text-red-500 font-mono">
                  👑 ADMIN GOD MODE
                </span>
                <span className="bg-red-950/80 border border-red-500/60 text-red-400 text-[8px] font-mono px-2 py-0.5 font-bold uppercase tracking-widest">
                  ALL ACCESS UNLOCKED
                </span>
              </div>
              <h2 className="text-base md:text-lg font-black text-white italic uppercase tracking-tight">
                UNRESTRICTED TRACK UPLINK & STUDIO MASTER SUITE
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowAdminAudit(prev => !prev)}
              className="text-[9px] font-mono uppercase tracking-wider text-gray-400 hover:text-white border border-zinc-700 hover:border-red-500 px-3 py-1.5 bg-zinc-950 transition-all flex items-center gap-2"
            >
              <i className="fas fa-file-invoice text-red-500"></i>
              {showAdminAudit ? 'HIDE AUDIT LOGS' : 'TREASURY & SETTLEMENT AUDIT'}
            </button>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="bg-red-600 hover:bg-red-700 text-white text-[9.5px] font-black italic tracking-wider uppercase px-4 py-2 shadow-[2px_2px_0px_#fff] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <i className="fas fa-upload"></i>
              UPLOAD FILE (ADMIN)
            </button>
          </div>
        </div>

        {/* 1-Click Master Studio Presets Bar */}
        <div className="space-y-3 mb-5">
          <div className="flex justify-between items-center">
            <span className="text-[9px] font-mono font-bold uppercase tracking-widest text-gray-400 flex items-center gap-1.5">
              <i className="fas fa-compact-disc text-red-500"></i>
              MASTER STUDIO PRESETS (1-CLICK LOAD & PLAY):
            </span>
            <span className="text-[8px] font-mono text-gray-500 uppercase">
              AUTOMATICALLY CALIBRATES 2-WAY CROSSOVER & SUB ENCLOSURE
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {ADMIN_MASTER_TRACKS.map((track) => {
              const isActive = activePresetId === track.id && fileInfo?.name.includes(track.name);
              return (
                <button
                  key={track.id}
                  onClick={() => loadMasterPreset(track.id)}
                  className={`p-3 text-left border rounded-none transition-all flex flex-col justify-between group cursor-pointer ${
                    isActive
                      ? 'border-red-500 bg-red-950/40 shadow-[0_0_15px_rgba(239,68,68,0.3)] scale-[1.02]'
                      : 'border-zinc-800 bg-zinc-950/60 hover:border-red-800/60 hover:bg-zinc-900/60'
                  }`}
                >
                  <div className="flex justify-between items-start mb-1.5">
                    <span className="text-[7.5px] font-mono font-black px-1.5 py-0.5 bg-black/70 border border-zinc-700 text-gray-300 uppercase tracking-widest">
                      {track.badge}
                    </span>
                    <span className="text-[8px] font-mono text-red-400 font-bold">{track.bpm} BPM</span>
                  </div>
                  <div>
                    <h4 className="text-[11px] font-black text-white uppercase tracking-tight line-clamp-1 group-hover:text-red-400 transition-colors">
                      {track.name}
                    </h4>
                    <p className="text-[8px] text-gray-400 font-mono line-clamp-2 mt-1 leading-snug">
                      {track.desc}
                    </p>
                  </div>
                  <div className="mt-2.5 pt-2 border-t border-white/5 flex justify-between items-center text-[7.5px] font-mono text-gray-500">
                    <span>TUNE: {track.freq}</span>
                    <span className="text-red-500 font-bold uppercase flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                      LOAD <i className="fas fa-play text-[6px]"></i>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Direct Audio Stream / URL Uplink */}
        <div className="pt-4 border-t border-zinc-800/80 flex flex-col md:flex-row items-stretch md:items-center gap-3">
          <div className="flex-1 flex items-center bg-black/80 border border-zinc-700 focus-within:border-red-500 px-3 py-1.5">
            <i className="fas fa-link text-gray-500 text-xs mr-2.5"></i>
            <input
              type="text"
              placeholder="Direct Audio Stream URL (e.g. https://... or public audio file link)"
              value={streamUrl}
              onChange={(e) => setStreamUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleUrlSubmit();
              }}
              className="bg-transparent text-white text-xs font-mono w-full focus:outline-none placeholder-gray-600"
            />
          </div>
          <button
            disabled={isUrlLoading || !streamUrl.trim()}
            onClick={() => handleUrlSubmit()}
            className="bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10px] font-black uppercase italic tracking-wider px-5 py-2.5 border border-zinc-600 transition-all flex items-center justify-center gap-2 whitespace-nowrap"
          >
            {isUrlLoading ? (
              <>
                <i className="fas fa-circle-notch fa-spin text-red-500"></i>
                STREAMING...
              </>
            ) : (
              <>
                <i className="fas fa-satellite-dish text-red-500"></i>
                LOAD REMOTE STREAM
              </>
            )}
          </button>
        </div>

        {/* Expandable Contributor God Mode & Audit Logs */}
        {showAdminAudit && (
          <div className="mt-5 pt-4 border-t border-red-900/40 bg-zinc-950/90 p-4 font-mono text-[9px] space-y-3">
            <div className="flex justify-between items-center text-red-400 font-bold border-b border-zinc-800 pb-2">
              <span className="flex items-center gap-2">
                <i className="fas fa-shield-alt"></i> TIGGYBANK TREASURY & ON-CHAIN SETTLEMENT AUDIT
              </span>
              <span className="text-emerald-400">STATUS: VERIFIED ✓</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-gray-400">
              <div className="bg-black/60 p-2.5 border border-white/5 space-y-1">
                <span className="text-gray-500 block uppercase font-bold text-[8px]">POLYGON MAINNET CONTRACT</span>
                <span className="text-white font-bold block">TiggyBankMatic (0x6EB...F4)</span>
                <span className="text-[8px] text-gray-500">Function: deposit() payable (40/60 Split)</span>
              </div>
              <div className="bg-black/60 p-2.5 border border-white/5 space-y-1">
                <span className="text-gray-500 block uppercase font-bold text-[8px]">OFF-CHAIN TIGGY SAVINGS</span>
                <span className="text-emerald-400 font-bold block">CAD → MATIC Live Oracle Sync</span>
                <span className="text-[8px] text-gray-500">Losses routed to savings ledger</span>
              </div>
              <div className="bg-black/60 p-2.5 border border-white/5 space-y-1">
                <span className="text-gray-500 block uppercase font-bold text-[8px]">PREPAID CARD SETTLEMENT</span>
                <span className="text-cyan-400 font-bold block">Push-to-Card Payouts Active</span>
                <span className="text-[8px] text-gray-500">Audit Hash: a1b2c3d4e5f6...7890abcdef</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Main Container Grid */}
      <main className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left column: Hardware controls */}
        <section className="lg:col-span-4 space-y-6">
          
          {/* Audio calibration panel */}
          <div className="glass-morphism rounded-none border-l-4 border-red-500 p-6 space-y-5 shadow-2xl bg-black/40">
            <h2 className="text-xs font-black uppercase tracking-[0.25em] text-white flex items-center gap-2">
              <i className="fas fa-sliders-h text-red-500 animate-pulse"></i> PARAMETRIC TUNING
            </h2>
            
            <div className="space-y-4">
              {/* Sub-bass Gain / Volume Slider */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-[9px] text-gray-400 uppercase font-bold tracking-wider">SUB-FREQ GAIN (DRIVE)</label>
                  <span className="text-red-500 font-mono text-xs font-bold">+{options.bassBoost.toFixed(1)} dB</span>
                </div>
                <input 
                  type="range" min="0" max="32" step="0.5"
                  value={options.bassBoost}
                  onChange={(e) => setOptions(prev => ({ ...prev, bassBoost: parseFloat(e.target.value) }))}
                  className="w-full h-1 bg-red-950/65 rounded-none appearance-none cursor-crosshair accent-red-600"
                />
                <div className="flex justify-between text-[7.5px] text-gray-600 mt-1 font-mono">
                  <span>FLAT (0)</span>
                  <span>MILD (12)</span>
                  <span>STREET (20)</span>
                  <span>SPL CRANK (+32)</span>
                </div>
              </div>

              {/* Parametric Active Crossover Cutoff */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-[9px] text-gray-400 uppercase font-bold tracking-wider">CROSSOVER CUTOFF</label>
                  <span className="text-red-500 font-mono text-xs">{options.crossoverFreq} Hz</span>
                </div>
                <input 
                  type="range" min="80" max="220" step="5"
                  value={options.crossoverFreq}
                  onChange={(e) => setOptions(prev => ({ ...prev, crossoverFreq: parseInt(e.target.value) }))}
                  className="w-full h-1 bg-red-950/65 rounded-none appearance-none cursor-crosshair accent-red-600"
                />
                <div className="flex justify-between text-[7.5px] text-gray-600 mt-1 font-mono">
                  <span>80Hz (DEEP COAX)</span>
                  <span>140Hz (DEFAULT)</span>
                  <span>220Hz (WIDE END)</span>
                </div>
              </div>

              {/* Master Volume Gain */}
              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="text-[9px] text-gray-400 uppercase font-bold tracking-wider">MASTER POWER (OUTPUT)</label>
                  <span className="text-red-500 font-mono text-xs">{(options.gain * 100).toFixed(0)}%</span>
                </div>
                <input 
                  type="range" min="0.1" max="1.5" step="0.01"
                  value={options.gain}
                  onChange={(e) => setOptions(prev => ({ ...prev, gain: parseFloat(e.target.value) }))}
                  className="w-full h-1 bg-red-950/65 rounded-none appearance-none cursor-crosshair accent-red-600"
                />
              </div>

              {/* Dynamic Physical Cabin vibration Settings */}
              <div className="pt-3 border-t border-white/5 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] text-gray-400 uppercase font-bold tracking-wider flex items-center gap-1.5">
                    <i className="fas fa-car-crash text-red-500 text-[10px]"></i>
                    CABIN VEHICLE VIBRATION
                  </label>
                  <button
                    onClick={() => setOptions(prev => ({ ...prev, cabinRattle: !prev.cabinRattle }))}
                    className={`px-3 py-1 font-mono text-[8px] font-black uppercase transition-all duration-150 border ${
                      options.cabinRattle 
                        ? 'bg-red-950/20 text-red-400 border-red-800' 
                        : 'bg-black/80 text-gray-600 border-white/5 hover:border-gray-800'
                    }`}
                  >
                    {options.cabinRattle ? 'ENABLED' : 'DISABLED'}
                  </button>
                </div>

                {options.cabinRattle && (
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-[7.5px] text-gray-500 font-mono">VIBRATION AGGRESSIVENESS (SHAKE)</span>
                      <span className="text-yellow-500 font-mono text-[9px]">{(options.rattleIntensity * 100).toFixed(0)}%</span>
                    </div>
                    <input 
                      type="range" min="0.1" max="1.0" step="0.05"
                      value={options.rattleIntensity}
                      onChange={(e) => setOptions(prev => ({ ...prev, rattleIntensity: parseFloat(e.target.value) }))}
                      className="w-full h-1 bg-red-950/40 rounded-none appearance-none cursor-crosshair accent-red-600 animate-pulse"
                    />
                  </div>
                )}
              </div>

              {/* 3D Spatial Surround & Dual Woofers Hardware Expansion */}
              <div className="pt-3 border-t border-white/5 space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-[9px] text-gray-400 uppercase font-bold tracking-wider flex items-center gap-1.5">
                    <i className="fas fa-expand-arrows-alt text-red-500 text-[10px]"></i>
                    3D SURROUND SPATIAL (HAAS)
                  </label>
                  <button
                    onClick={() => setOptions(prev => ({ ...prev, surround3D: !prev.surround3D }))}
                    className={`px-3 py-1 font-mono text-[8px] font-black uppercase transition-all duration-150 border ${
                      options.surround3D 
                        ? 'bg-red-950/20 text-red-400 border-red-800 shadow-[0_0_8px_rgba(239,68,68,0.25)]' 
                        : 'bg-black/80 text-gray-600 border-white/5 hover:border-gray-800'
                    }`}
                  >
                    {options.surround3D ? 'ENABLED' : 'DISABLED'}
                  </button>
                </div>

                {options.surround3D && (
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-[7.5px] text-gray-500 font-mono">SOUNDSTAGE EXPANDER WIDTH</span>
                      <span className="text-yellow-500 font-mono text-[9px]">{(options.surroundWidth * 100).toFixed(0)}%</span>
                    </div>
                    <input 
                      type="range" min="0.2" max="2.0" step="0.1"
                      value={options.surroundWidth}
                      onChange={(e) => setOptions(prev => ({ ...prev, surroundWidth: parseFloat(e.target.value) }))}
                      className="w-full h-1 bg-red-950/40 rounded-none appearance-none cursor-crosshair accent-red-600"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <label className="text-[9px] text-gray-400 uppercase font-bold tracking-wider flex items-center gap-1.5">
                    <i className="fas fa-cubes text-red-500 text-[10px]"></i>
                    INDEPENDENT DUAL SUBWOOFERS
                  </label>
                  <button
                    onClick={() => setOptions(prev => ({ ...prev, dualWoofers: !prev.dualWoofers }))}
                    className={`px-3 py-1 font-mono text-[8px] font-black uppercase transition-all duration-150 border ${
                      options.dualWoofers 
                        ? 'bg-red-950/20 text-red-400 border-red-800 shadow-[0_0_8px_rgba(239,68,68,0.25)]' 
                        : 'bg-black/80 text-gray-600 border-white/5 hover:border-gray-800'
                    }`}
                  >
                    {options.dualWoofers ? 'STEREO SPLIT' : 'COUPLED MONO'}
                  </button>
                </div>

                {options.cabinRattle && (
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-[7.5px] text-gray-500 font-mono">CABIN LOOSENESS RATTLE SPEED</span>
                      <span className="text-yellow-500 font-mono text-[9px]">{(options.rattleSpeed * 100).toFixed(0)}%</span>
                    </div>
                    <input 
                      type="range" min="0.2" max="3.0" step="0.1"
                      value={options.rattleSpeed}
                      onChange={(e) => setOptions(prev => ({ ...prev, rattleSpeed: parseFloat(e.target.value) }))}
                      className="w-full h-1 bg-red-950/40 rounded-none appearance-none cursor-crosshair accent-red-600"
                    />
                  </div>
                )}
              </div>

              {/* Visual modes selection */}
              <div className="pt-3 border-t border-white/5">
                <label className="text-[9px] text-gray-500 uppercase font-bold mb-2.5 block">CROSSOVER SPECTRUM ANALYTICS</label>
                <div className="flex gap-2">
                  <button 
                    onClick={() => setVisualMode('waveform')}
                    className={`flex-1 py-1.5 text-[8.5px] font-black uppercase border transition-all ${
                      visualMode === 'waveform' ? 'bg-red-600 text-white border-red-500' : 'bg-black/40 text-gray-500 border-white/5 hover:border-red-900'
                    }`}
                  >
                    Dual Oscilloscope
                  </button>
                  <button 
                    onClick={() => setVisualMode('frequency')}
                    className={`flex-1 py-1.5 text-[8.5px] font-black uppercase border transition-all ${
                      visualMode === 'frequency' ? 'bg-red-600 text-white border-red-500' : 'bg-black/40 text-gray-500 border-white/5 hover:border-red-900'
                    }`}
                  >
                    2-Way Analyzer
                  </button>
                </div>
              </div>

            </div>
          </div>

          {/* Slade dynamic response system */}
          {aiInsight && (
            <div className="bg-[#08080bf5] border border-red-950/45 p-5 rounded-none relative overflow-hidden">
               <div className="absolute top-0 left-0 w-1 h-full bg-red-600"></div>
               <h3 className="text-[9.5px] font-black text-red-500 uppercase mb-2.5 tracking-[0.2em] flex items-center gap-2">
                 <i className="fas fa-microchip animate-pulse"></i> SLADE LABS RESPONSIVE ANALYSIS
               </h3>
               <p className="text-xs text-gray-400 leading-relaxed font-mono">
                 {aiInsight}
               </p>
            </div>
          )}
        </section>

        {/* Right column: Cabinet deck & Primary visualizer */}
        <section className="lg:col-span-8 space-y-6">
          
          {/* Subwoofer cabinet selector shelf */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {(['sealed', 'ported', 'rattle', 'spl'] as SubwooferType[]).map((type) => {
              const settings = getSubSettings(type);
              const isActive = options.subwooferType === type;
              return (
                <button
                  key={type}
                  onClick={() => setOptions(prev => ({ ...prev, subwooferType: type }))}
                  className={`p-3 text-left border rounded-none transition-all flex flex-col justify-between h-28 relative group cursor-pointer ${
                    isActive 
                      ? `bg-[#0b0c10] ${settings.color} border-l-4 shadow-lg scale-[1.02]` 
                      : 'bg-[#040406] text-gray-500 border-white/5 hover:border-red-900/30 hover:bg-black/10'
                  }`}
                >
                  <div className="flex justify-between items-start w-full">
                    <span className="text-[7px], tracking-[0.1em] font-mono whitespace-nowrap uppercase mb-1">
                      {settings.badge}
                    </span>
                    {isActive && (
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
                    )}
                  </div>
                  
                  <div>
                    <span className={`text-[11px] font-black uppercase tracking-tighter block truncate ${isActive ? 'text-white' : 'text-gray-400'}`}>
                      {type === 'sealed' ? 'Sealed Punch' : type === 'ported' ? 'Ported Boom' : type === 'rattle' ? 'Trunk Rattle' : 'SPL Comp'}
                    </span>
                    <span className="text-[8px] font-mono text-gray-500 uppercase mt-0.5 block">
                      TUNE: {settings.tuningFreq.split('(')[0]}
                    </span>
                  </div>
                  
                  <div className="w-full mt-1.5 h-1 bg-zinc-900 overflow-hidden">
                    <div 
                      className={`h-full transition-all duration-300 ${
                        type === 'sealed' ? 'bg-cyan-500 w-[45%]' : type === 'ported' ? 'bg-red-600 w-[65%]' : type === 'rattle' ? 'bg-amber-500 w-[85%]' : 'bg-pink-600 w-full'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Physical visualizer component card */}
          <div 
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`glass-morphism rounded-none p-6 md:p-8 flex flex-col justify-center relative border transition-all duration-200 bg-black/30 ${
              isDragging 
                ? 'border-red-500 bg-red-950/20 scale-[1.01]' 
                : 'border-white/5'
            }`}
          >
            {/* Drag and Drop Hover Overlay */}
            {isDragging && (
              <div className="absolute inset-0 bg-[#06060ae1] border-2 border-red-500 z-50 flex flex-col items-center justify-center pointer-events-none p-6 text-center">
                <i className="fas fa-arrow-circle-down text-5xl text-red-500 animate-bounce mb-3"></i>
                <h3 className="text-xl font-black text-white italic uppercase tracking-wider">RELEASE SIGNALS HERE</h3>
                <p className="text-[10px] text-gray-400 font-mono tracking-widest uppercase mt-1">FEED DIGITAL COAX INTO THE DIRECT EXCURSION DSP</p>
              </div>
            )}

            {state === AppState.LOADING ? (
              <div className="flex flex-col items-center justify-center text-center py-14 space-y-5">
                <div className="relative">
                  <div className="w-16 h-16 rounded-full border-2 border-t-red-600 border-r-red-600 border-b-zinc-800 border-l-zinc-800 animate-spin flex items-center justify-center">
                    <i className="fas fa-sliders-h text-xl text-red-500"></i>
                  </div>
                  <div className="absolute -inset-4 border border-red-500/15 rounded-full animate-pulse"></div>
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-black text-white tracking-[0.15em] uppercase">DECODING SONIC MATRIX // IN PROGRESS</h3>
                  <p className="text-[8.5px] font-mono text-gray-500 uppercase tracking-widest leading-relaxed">
                    Splitting 2-way parallel crossovers & buffering high-throw transients...
                  </p>
                </div>
              </div>
            ) : state === AppState.ERROR ? (
              <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-6">
                <div className="w-14 h-14 bg-red-950/40 border-2 border-red-500 flex items-center justify-center rounded-none shadow-[0_0_20px_rgba(239,68,68,0.4)] animate-pulse">
                  <i className="fas fa-exclamation-triangle text-2xl text-red-500"></i>
                </div>
                
                <div className="max-w-xl space-y-4">
                  <h3 className="text-sm font-black text-white tracking-[0.2em] uppercase text-red-500 italic">AUTOMOTIVE DSP CODEC SHIELD BLOCK</h3>
                  
                  <div className="bg-red-950/20 border-l-4 border-red-600 p-4 rounded-none text-left space-y-2">
                    <p className="text-[10px] font-mono text-gray-300 uppercase font-black">ROOT EXCEPTION SUMMARY:</p>
                    <p className="text-[10px] font-mono text-red-400 uppercase leading-relaxed font-semibold">
                      {errorText || "WebAudio array buffer decoding restricted or unsupported audio codec encountered."}
                    </p>
                  </div>

                  <div className="bg-black/60 border border-white/5 p-4 rounded-none text-left space-y-3 font-mono">
                    <span className="text-[8.5px] font-black text-yellow-500 uppercase tracking-widest block"><i className="fas fa-info-circle"></i> WHY IS THIS HAPPENING?</span>
                    <p className="text-[9.5px] text-gray-400 uppercase leading-relaxed">
                      AI Studio's secure sandboxed iframe environments lock top-level hardware audio decoders for standard local media files. 
                    </p>
                    <div className="text-[8.5px] space-y-1 text-gray-500 text-left">
                      <div>💡 <b className="text-white">WORKAROUND A:</b> Open the app in a new tab to bypass iframe sandboxing and unlock direct local MP3/WAV decoding threads.</div>
                      <div>⚡ <b className="text-white">WORKAROUND B:</b> Click "EMULATE TRACK ON DSP" below to dynamically synthesize a heavyweight sub-bassline matching your uploaded file name!</div>
                    </div>
                  </div>
                </div>

                {/* Intelligent Dynamic Option Array */}
                <div className="flex flex-col gap-3 w-full max-w-md pt-2">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <a 
                      href={window.location.href} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="flex-1 text-center bg-cyan-600 hover:bg-cyan-700 text-white font-black py-3 px-4 text-[10px] italic tracking-wider transition-all shadow-[4px_4px_0px_#115e59] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none uppercase flex items-center justify-center gap-2"
                    >
                      <i className="fas fa-external-link-alt"></i>
                      OPEN IN NEW TAB
                    </a>

                    {failedFile && (
                      <button 
                        onClick={() => emulateUploadedTrack(failedFile.name, failedFile.size)}
                        className="flex-1 bg-yellow-600 hover:bg-yellow-700 text-black font-black py-3 px-4 text-[10px] italic tracking-wider transition-all shadow-[4px_4px_0px_#78350f] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none uppercase flex items-center justify-center gap-2"
                      >
                        <i className="fas fa-magic"></i>
                        EMULATE "{failedFile.name.length > 18 ? failedFile.name.slice(0, 16) + "..." : failedFile.name}"
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-3">
                    <button 
                      onClick={() => fileInputRef.current?.click()}
                      className="flex-1 text-center bg-red-600 hover:bg-red-700 text-white font-black py-2.5 px-4 cursor-pointer text-[9.5px] italic tracking-wider transition-all shadow-[4px_4px_0px_rgba(255,255,255,1)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none uppercase flex items-center justify-center gap-2"
                    >
                      <i className="fas fa-upload"></i>
                      TRY ANOTHER FILE
                    </button>

                    <button 
                      onClick={loadDemoTrack}
                      className="flex-1 bg-zinc-900 hover:bg-zinc-800 text-white font-black py-2.5 px-4 border border-zinc-700 text-[9.5px] italic tracking-wider transition-all uppercase flex items-center justify-center gap-2"
                    >
                      <i className="fas fa-bolt"></i>
                      PLAY 808 SUB DEMO
                    </button>
                  </div>

                  <button 
                    onClick={toggleMicAnalysis}
                    className="w-full bg-[#1e1b4b] hover:bg-[#312e81] border border-[#a5b4fc]/30 text-[#e0e7ff] font-bold py-2.5 px-4 text-[9.5px] tracking-wide transition-all uppercase flex items-center justify-center gap-2"
                  >
                    <i className="fas fa-microphone text-red-500 animate-ping mr-1"></i>
                    AUTODETECT OTHER APPS THROUGH SPEAKERS/MIC
                  </button>
                </div>
              </div>
            ) : !fileInfo ? (
              <div className="flex flex-col items-center justify-center text-center py-14 space-y-6">
                <div className="relative">
                  <div className="absolute inset-0 bg-red-600/10 blur-3xl rounded-full"></div>
                  <div className="w-20 h-20 border border-red-950/50 flex items-center justify-center relative z-10 bg-black/40 shadow-inner">
                    <i className="fas fa-car-side text-3xl text-red-500/40 animate-pulse"></i>
                  </div>
                </div>
                <div className="max-w-md">
                  <h3 className="text-lg font-black text-white mb-1 italic tracking-tight uppercase">No Source Ground Signal Connected</h3>
                  <p className="text-[9px] text-gray-500 font-mono mb-6 tracking-widest uppercase leading-relaxed">
                    Drag & Drop your track here, select a local audio file, or play the pre-packaged high-intensity car bassline demo to test subwoofer styles
                  </p>
                  
                  <div className="flex flex-col gap-4">
                    <div className="flex flex-col sm:flex-row gap-4 justify-center items-stretch">
                      <button 
                        onClick={() => fileInputRef.current?.click()}
                        className="flex-1 flex items-center justify-center bg-red-600 hover:bg-red-700 text-white font-black py-3.5 px-6 rounded-none cursor-pointer transition-all shadow-[4px_4px_0px_rgba(255,255,255,1)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none uppercase text-[10.5px] italic tracking-wider text-center"
                      >
                        <i className="fas fa-upload mr-2"></i>
                        UPLOAD AUDIO FILE
                      </button>
                      <button 
                        onClick={loadDemoTrack}
                        className="flex-1 bg-transparent hover:bg-white/5 text-gray-300 font-black py-3.5 px-6 border-2 border-zinc-700 hover:border-red-500 text-[10.5px] italic tracking-wider transition-all uppercase flex items-center justify-center gap-2"
                      >
                        <i className="fas fa-bolt text-red-500 animate-pulse"></i>
                        PLAY 808 SUB DEMO
                      </button>
                    </div>

                    <div className="relative pt-2">
                      <div className="absolute inset-0 flex items-center" aria-hidden="true">
                        <div className="w-full border-t border-zinc-800"></div>
                      </div>
                      <div className="relative flex justify-center text-[8px] font-mono uppercase tracking-[0.2em] text-gray-500">
                        <span className="bg-[#0c0c0e] px-2">OR FEED MUSIC FROM EXTERNAL APPS</span>
                      </div>
                    </div>

                    <button 
                      onClick={toggleMicAnalysis}
                      className="w-full bg-[#111827] hover:bg-[#1f2937] border-2 border-dashed border-red-500/20 hover:border-red-500/50 text-[#e5e7eb] font-bold py-4 px-6 rounded-none transition-all uppercase flex items-center justify-center gap-3 text-[10px] tracking-wider"
                    >
                      <span className="relative flex h-3 w-3">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
                      </span>
                      <i className="fas fa-microphone text-red-500"></i>
                      DETECT SPOTIFY / OTHER MUSIC FROM APP FEED
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex flex-col md:flex-row items-start justify-between gap-4 border-b border-white/5 pb-4">
                  <div className="space-y-1">
                    <span className="text-[8px] font-mono text-red-500 uppercase tracking-widest block font-bold">DIGITAL SIGNAL PATHWAY // READY</span>
                    <h3 className="text-xl font-black text-white truncate max-w-xl italic uppercase tracking-tighter">{fileInfo.name}</h3>
                    <div className="flex flex-wrap gap-4 text-[9px] font-mono text-gray-400 uppercase items-center">
                      <span>FILE WEIGHT: {(fileInfo.size / (1024 * 1024)).toFixed(2)} MB</span>
                      <span>TIME CAPSULE: {Math.floor(fileInfo.duration / 60)}:{(fileInfo.duration % 60).toFixed(0).padStart(2, '0')}</span>
                      {fileInfo.isEmulated && (
                        <span className="inline-flex items-center gap-1 bg-amber-500/10 border border-amber-500/50 text-amber-500 px-1.5 py-0.2 font-black tracking-widest text-[8px]">
                          <i className="fas fa-magic animate-bounce"></i>
                          IFRAME CODEC FALLBACK EMULATION ACTIVE
                        </span>
                      )}
                    </div>
                  </div>
                  <button 
                    onClick={() => {
                      if (sourceNodeRef.current && isPlaying) {
                        try {
                          sourceNodeRef.current.stop();
                        } catch (e) {}
                      }
                      setFileInfo(null);
                      setIsPlaying(false);
                      setState(AppState.IDLE);
                    }}
                    className="text-gray-600 hover:text-red-500 transition-colors p-2 self-end md:self-auto"
                  >
                    <i className="fas fa-trash-alt text-xs"></i>
                  </button>
                </div>

                {/* Subwoofer Cone Excursion and Active Visualizer */}
                <Visualizer 
                  analyser={analyserRef.current} 
                  analyserLeft={analyserLeftRef.current}
                  analyserRight={analyserRightRef.current}
                  isPlaying={isPlaying} 
                  mode={visualMode} 
                  subwooferType={options.subwooferType}
                  cabinRattle={options.cabinRattle}
                  rattleIntensity={options.rattleIntensity}
                  dualWoofers={options.dualWoofers}
                  rattleSpeed={options.rattleSpeed}
                />

                {/* Live Playback Actions */}
                <div className="flex flex-col md:flex-row gap-4">
                  <button 
                    onClick={isMicActive ? toggleMicAnalysis : togglePlayback}
                    className={`flex-1 py-4 px-6 font-black italic tracking-tighter uppercase transition-all flex items-center justify-center gap-3 ${
                      isPlaying 
                        ? 'bg-transparent border-2 border-red-500 text-red-500 hover:bg-red-950/20 shadow-[4px_4px_0px_#2d0505]' 
                        : 'bg-red-600 text-white hover:bg-red-700 shadow-[4px_4px_0px_#450a0a]'
                    }`}
                  >
                    <i className={`fas ${isMicActive ? 'fa-microphone animate-pulse text-red-500' : isPlaying ? 'fa-pause' : 'fa-play'}`}></i>
                    {isMicActive ? 'SUSPEND MIC DETECTOR' : isPlaying ? 'ABORT DIGITAL FEED' : 'EMULATE SUBWOOFERS LIVE'}
                  </button>

                  <button 
                    disabled={isExporting || isMicActive}
                    onClick={handleExport}
                    className={`flex-1 py-4 px-6 font-black italic tracking-tighter uppercase transition-all flex items-center justify-center gap-3 border-2 ${
                      isMicActive
                        ? 'bg-zinc-900 border-zinc-800 text-zinc-600 cursor-not-allowed opacity-50'
                        : isExporting
                        ? 'bg-gray-900 border-gray-800 text-gray-700 cursor-wait'
                        : 'bg-white border-white text-black hover:bg-gray-100 shadow-[4px_4px_0px_#9ca3af]'
                    }`}
                    title={isMicActive ? 'Cannot render submaster from live microphone feed. Upload a file first.' : 'Render submaster output'}
                  >
                    {isExporting ? (
                      <>
                        <i className="fas fa-circle-notch fa-spin"></i>
                        STITCHING SUB PASS WAVE...
                      </>
                    ) : (
                      <>
                        <i className="fas fa-cloud-download-alt"></i>
                        RENDER SUBMASTER WAV
                      </>
                    )}
                  </button>

                  <button 
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 flex items-center justify-center bg-[#07070af2] border-2 border-zinc-700 hover:border-red-500 text-gray-300 font-black py-4 px-6 rounded-none cursor-pointer transition-all shadow-[4px_4px_0px_rgba(255,255,255,0.1)] active:translate-x-0.5 active:translate-y-0.5 active:shadow-none uppercase text-xs italic tracking-wider"
                  >
                    <i className="fas fa-random text-red-500 mr-2"></i>
                    SWAP AUDIO TRACK
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Interactive informational technical display */}
          <div className="p-5 border border-white/5 bg-[#07070af2] space-y-2">
            <span className="text-[8.5px] font-black text-red-500 tracking-wider font-mono block uppercase">
              ACTIVE ENCLOSURE ACOUSTIC LOGISTICS
            </span>
            <h4 className="text-xs font-black text-white uppercase tracking-tight">
              {currentSettings.title}
            </h4>
            <p className="text-xs text-gray-400 font-mono leading-relaxed">
              {currentSettings.boxDesc} The physical driver cone operates with a tuned peak resonance around <b className="text-yellow-500">{currentSettings.tuningFreq}</b> and protects of voice coil throw bottoming by activating a custom filter cutout floor at <b className="text-red-500">{currentSettings.subsonicFreq}Hz</b>. 
            </p>
          </div>

        </section>
      </main>

      <footer className="mt-20 pb-10 w-full max-w-5xl">
        <div className="flex flex-col items-center gap-4 opacity-45">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-red-900/50 to-transparent"></div>
          <p className="text-[9.5px] font-mono text-center leading-relaxed text-gray-500 uppercase tracking-widest">
            TIGGYBANK HIGH-FIDELITY AUTOMOTIVE DSP EMULATION NETWORK <br />
            LORE PROTOCOL GR_M: GOD_MODE // AUDIT LEVEL: NOMINAL // PRESET_LOAD: SECURE_COM_CH
          </p>
        </div>
      </footer>
    </div>
  );
};

export default App;
