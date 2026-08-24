import React, { useRef, useEffect } from 'react';
import { SubwooferType } from '../types';

interface VisualizerProps {
  analyser: AnalyserNode | null;
  analyserLeft?: AnalyserNode | null;
  analyserRight?: AnalyserNode | null;
  isPlaying: boolean;
  mode: 'waveform' | 'frequency';
  subwooferType: SubwooferType;
  cabinRattle: boolean;
  rattleIntensity: number;
  dualWoofers?: boolean;
  rattleSpeed?: number;
}

const Visualizer: React.FC<VisualizerProps> = ({
  analyser,
  analyserLeft = null,
  analyserRight = null,
  isPlaying,
  mode,
  subwooferType,
  cabinRattle,
  rattleIntensity,
  dualWoofers = true,
  rattleSpeed = 1.0,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<number>();

  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // We'll analyze frequency data in all visual modes to determine structural sub-bass energy
    const bufferLength = analyser ? analyser.frequencyBinCount : 512;
    const audioDataArray = new Uint8Array(bufferLength);
    const audioDataArrayLeft = new Uint8Array(bufferLength);
    const audioDataArrayRight = new Uint8Array(bufferLength);
    const visualizationArray = new Uint8Array(bufferLength / 2);

    // Calculate bin index corresponding to our crossover frequency (approx 150Hz)
    const sampleRate = analyser?.context.sampleRate || 44100;
    const fftSize = analyser?.fftSize || 1024;
    const hzPerBin = sampleRate / fftSize;
    const bassCutoffBin = Math.floor(150 / hzPerBin);

    let smoothedBass = 0;
    let smoothedBassLeft = 0;
    let smoothedBassRight = 0;

    const draw = () => {
      animationRef.current = requestAnimationFrame(draw);

      // 1. Fetch current spectra or simulate dynamically if blockaded by iframe/browser security limits
      if (analyser) {
        analyser.getByteFrequencyData(audioDataArray);
        
        if (analyserLeft && analyserRight) {
          analyserLeft.getByteFrequencyData(audioDataArrayLeft);
          analyserRight.getByteFrequencyData(audioDataArrayRight);
        } else {
          audioDataArrayLeft.set(audioDataArray);
          audioDataArrayRight.set(audioDataArray);
        }
      } else if (isPlaying) {
        // High fidelity pseudo-random DSP simulation matching real beats
        const t = (Date.now() / 1000) * rattleSpeed;
        const speedFactor = subwooferType === 'sealed' ? 1.4 : subwooferType === 'spl' ? 1.6 : 1.25;
        const beatFreq = 60 / 120; // 120 BPM base rhythm
        const phase = (t / beatFreq) % 1.0;
        
        // Massive low-shelf sub hits (approx 35Hz rumble envelope)
        const hitEnvelope = Math.max(0, Math.exp(-phase * 5.0) * Math.sin(t * Math.PI * 4.0));
        
        // Slightly offset left and right to simulate ultra-wide 3D surround sound separation
        const subVibrationLeft = hitEnvelope * 0.85 + Math.max(0, Math.sin(t * 8.0) * 0.15);
        const subVibrationRight = hitEnvelope * 0.77 + Math.max(0, Math.sin(t * 8.0 + 1.5) * 0.22); // Phase shifted right peak
        const subVibrationAvg = (subVibrationLeft + subVibrationRight) / 2;

        for (let i = 0; i < audioDataArray.length; i++) {
          let val = 0;
          if (i < bassCutoffBin) {
            val = subVibrationAvg * 220 + Math.random() * 32;
            audioDataArrayLeft[i] = Math.max(0, Math.min(255, subVibrationLeft * 220 + Math.random() * 32));
            audioDataArrayRight[i] = Math.max(0, Math.min(255, subVibrationRight * 220 + Math.random() * 32));
          } else if (i < bassCutoffBin * 3) {
            val = Math.max(0, (subVibrationAvg * 120 * Math.exp(-(i - bassCutoffBin) / 6))) + Math.random() * 22;
            audioDataArrayLeft[i] = Math.max(0, Math.min(255, Math.max(0, (subVibrationLeft * 120 * Math.exp(-(i - bassCutoffBin) / 6))) + Math.random() * 22));
            audioDataArrayRight[i] = Math.max(0, Math.min(255, Math.max(0, (subVibrationRight * 120 * Math.exp(-(i - bassCutoffBin) / 6))) + Math.random() * 22));
          } else {
            val = 25 + 32 * Math.sin(t * speedFactor * 4.0 + i * 0.1) * Math.exp(-(i - bassCutoffBin * 3) / 95) + Math.random() * 12;
            audioDataArrayLeft[i] = Math.max(0, Math.min(255, val + (Math.random() - 0.5) * 10));
            audioDataArrayRight[i] = Math.max(0, Math.min(255, val + (Math.random() - 0.5) * 10));
          }
          audioDataArray[i] = Math.max(0, Math.min(255, val));
        }

        if (mode === 'waveform') {
          for (let i = 0; i < visualizationArray.length; i++) {
            visualizationArray[i] = 128 + Math.sin(t * 14.0 + i * 0.08) * 44 * subVibrationAvg + (Math.random() - 0.5) * 12;
          }
        }
      } else {
        audioDataArray.fill(0);
        audioDataArrayLeft.fill(0);
        audioDataArrayRight.fill(0);
        visualizationArray.fill(128);
      }
      
      // Calculate active sub-bass energy (frequencies below 150Hz) separately for left, right, and master
      let bassSum = 0, bassSumLeft = 0, bassSumRight = 0;
      let count = 0;
      for (let i = 0; i < Math.min(bassCutoffBin, audioDataArray.length); i++) {
        bassSum += audioDataArray[i];
        bassSumLeft += audioDataArrayLeft[i];
        bassSumRight += audioDataArrayRight[i];
        count++;
      }
      
      const rawBassEnergy = count > 0 ? (bassSum / count) / 255 : 0;
      const rawBassEnergyLeft = count > 0 ? (bassSumLeft / count) / 255 : 0;
      const rawBassEnergyRight = count > 0 ? (bassSumRight / count) / 255 : 0;
      
      // Apply smoothing for natural speaker return-spring dynamics
      const decayRate = subwooferType === 'sealed' ? 0.3 : 0.15; // Tight sealed boxes return faster!
      smoothedBass = smoothedBass * (1 - decayRate) + rawBassEnergy * decayRate;
      smoothedBassLeft = smoothedBassLeft * (1 - decayRate) + rawBassEnergyLeft * decayRate;
      smoothedBassRight = smoothedBassRight * (1 - decayRate) + rawBassEnergyRight * decayRate;

      // 2. Perform Physical Cabin Screen Shake
      if (isPlaying && cabinRattle && smoothedBass > 0.15) {
        // Base vibration formula based on sub-bass intensity and user setting
        const maxOffset = smoothedBass * 18 * rattleIntensity;
        const rattleTypeMult = subwooferType === 'rattle' ? 1.5 : (subwooferType === 'spl' ? 1.3 : 0.8);
        const shakeX = (Math.random() - 0.5) * maxOffset * rattleTypeMult;
        const shakeY = (Math.random() - 0.5) * maxOffset * rattleTypeMult;
        
        // Directly apply to the DOM container for 60fps hardware performance
        if (containerRef.current) {
          containerRef.current.style.transform = `translate(${shakeX}px, ${shakeY}px)`;
          containerRef.current.style.borderColor = `rgba(239, 68, 68, ${0.2 + smoothedBass * 0.6})`;
          containerRef.current.style.boxShadow = `inset 0 0 30px rgba(220, 38, 38, ${smoothedBass * 0.35})`;
        }
      } else {
        if (containerRef.current) {
          containerRef.current.style.transform = 'translate(0px, 0px)';
          containerRef.current.style.borderColor = 'rgba(239, 68, 68, 0.2)';
          containerRef.current.style.boxShadow = 'none';
        }
      }

      // 3. Clear canvas and prepare drawing
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Subtle background grid
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.05)';
      ctx.lineWidth = 1;
      const gridSpacing = 40;
      for (let i = 0; i < canvas.width; i += gridSpacing) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, canvas.height);
        ctx.stroke();
      }
      for (let j = 0; j < canvas.height; j += gridSpacing) {
        ctx.beginPath();
        ctx.moveTo(0, j);
        ctx.lineTo(canvas.width, j);
        ctx.stroke();
      }

      // Draw original spectrum or waveform in the CENTER channel (between the subwoofers)
      const centerWidth = canvas.width - 340;
      const startX = 170;
      
      if (mode === 'waveform') {
        if (analyser) {
          analyser.getByteTimeDomainData(visualizationArray);
        }
        
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        
        const sliceWidth = centerWidth / (visualizationArray.length / 2);
        let currentX = startX;
        
        for (let i = 0; i < visualizationArray.length / 2; i++) {
          const v = visualizationArray[i] / 128.0;
          const y = (v * canvas.height / 2) + (canvas.height / 8) - 10;
          if (i === 0) {
            ctx.moveTo(currentX, y);
          } else {
            ctx.lineTo(currentX, y);
          }
          currentX += sliceWidth;
        }
        ctx.stroke();
      } else {
        // Draw centered compact spectrum (100Hz - 8kHz)
        const displayBins = Math.floor(visualizationArray.length * 0.4);
        const barWidth = (centerWidth / displayBins) - 1;
        let currentX = startX;

        for (let i = 0; i < displayBins; i++) {
          const barHeight = (audioDataArray[i + 5] / 255) * (canvas.height - 60);
          
          // Color gradient from center out
          if (i < bassCutoffBin) {
            ctx.fillStyle = `rgb(255, ${Math.min(255, audioDataArray[i] + 80)}, 0)`;
          } else {
            ctx.fillStyle = 'rgb(239, 68, 68)';
          }

          ctx.fillRect(currentX, canvas.height - 40 - barHeight, Math.max(1, barWidth), barHeight);
          currentX += barWidth + 1;
        }
      }

      // Draw custom bass status text under center spectrum
      ctx.fillStyle = isPlaying ? 'rgba(239, 68, 68, 0.4)' : 'rgba(255, 255, 255, 0.15)';
      ctx.font = '7px monospace';
      ctx.textAlign = 'center';
      
      const activeLabel = `CABIN PRESSURE: ${(smoothedBass * 148).toFixed(1)} dB SPL // EXCURSION: ${(smoothedBass * 100).toFixed(0)}%`;
      ctx.fillText(activeLabel, canvas.width / 2, canvas.height - 18);

      // 4. DRAW PHYSICALLY EMULATED CAR SUBWOOFER CONES!
      // Subwoofer positions
      const sub1X = 85;
      const sub2X = canvas.width - 85;
      const subY = canvas.height / 2 - 5;
      const baseRadius = 55;

      // Draw both subwoofers independently with true 3D spatial excursion
      drawSubwooferSpeaker(ctx, sub1X, subY, baseRadius, dualWoofers ? smoothedBassLeft : smoothedBass, 'LEFT_AMP', isPlaying);
      drawSubwooferSpeaker(ctx, sub2X, subY, baseRadius, dualWoofers ? smoothedBassRight : smoothedBass, 'RIGHT_AMP', isPlaying);

      // 5. Draw Central Bass Port with sound wave distortion lines
      drawPort(ctx, canvas.width / 2, canvas.height / 2 - 25, smoothedBass, isPlaying);
    };

    // Subwoofer Renderer
    const drawSubwooferSpeaker = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      radius: number,
      bass: number,
      label: string,
      playing: boolean
    ) => {
      // Excursion offset (how much the cone pushes forward out of the box screen)
      const excursion = playing ? bass * 12 : 0;
      
      // Box frame outer plate
      ctx.fillStyle = '#0f0f12';
      ctx.strokeStyle = '#27272a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, radius + 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Outer metal bezel
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
      ctx.stroke();

      // Screw heads along bezel (pro car aesthetic)
      ctx.fillStyle = '#3f3f46';
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
        const screwX = x + Math.cos(angle) * (radius + 4);
        const screwY = y + Math.sin(angle) * (radius + 4);
        ctx.beginPath();
        ctx.arc(screwX, screwY, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Dynamic glowing LED ring based on sub power
      const ledInten = playing ? Math.floor(bass * 160) : 0;
      ctx.strokeStyle = `rgba(239, 68, 68, ${playing ? 0.2 + bass * 0.8 : 0.05})`;
      ctx.shadowBlur = playing ? bass * 16 : 0;
      ctx.shadowColor = 'rgba(220, 38, 38, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, radius + 1, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0; // reset

      // Rubber spider/surround roll (grows and stretches on throw!)
      const surroundRadius = radius - 5 + (excursion * 0.35);
      const surroundGrd = ctx.createRadialGradient(x, y, surroundRadius - 8, x, y, surroundRadius + 3);
      surroundGrd.addColorStop(0, '#101011');
      surroundGrd.addColorStop(0.5, '#202022');
      surroundGrd.addColorStop(0.9, '#2d2d30');
      surroundGrd.addColorStop(1, '#0e0e0f');
      ctx.fillStyle = surroundGrd;
      ctx.beginPath();
      ctx.arc(x, y, surroundRadius + 2, 0, Math.PI * 2);
      ctx.fill();

      // Kevlar / Polypropylene driver cone
      const coneRadius = radius - 14 + (excursion * 0.45);
      const coneGrd = ctx.createRadialGradient(
        x - (excursion * 0.1),
        y - (excursion * 0.1),
        0,
        x,
        y,
        coneRadius
      );
      coneGrd.addColorStop(0, '#2d2d31');
      coneGrd.addColorStop(0.4, '#1b1b1e');
      coneGrd.addColorStop(0.92, '#121213');
      coneGrd.addColorStop(1, '#2c2c31');
      
      ctx.fillStyle = coneGrd;
      ctx.beginPath();
      ctx.arc(x, y, coneRadius, 0, Math.PI * 2);
      ctx.fill();

      // Woven texturing on the cone to resemble Kevlar
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.015)';
      ctx.lineWidth = 1;
      for (let r = 8; r < coneRadius; r += 5) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Dust cap (central dome which pops forward significantly on hits!)
      const capRadius = radius * 0.42 + (excursion * 0.6);
      
      // Micro-shaking of dust cap on extreme hits to simulate physical strain/loose glue rattling
      let capX = x;
      let capY = y;
      if (playing && bass > 0.15) {
        const rattleTypeMult = subwooferType === 'rattle' ? 3.0 : (subwooferType === 'spl' ? 2.0 : 1.2);
        capX += (Math.random() - 0.5) * bass * 2.8 * rattleTypeMult * rattleIntensity;
        capY += (Math.random() - 0.5) * bass * 2.8 * rattleTypeMult * rattleIntensity;
      }

      const capGrd = ctx.createRadialGradient(
        capX - (excursion * 0.3),
        capY - (excursion * 0.3),
        0,
        capX,
        capY,
        capRadius
      );
      
      // Color dust cap based on cabinet configuration
      let accentColor = '#ee4444';
      if (subwooferType === 'rattle') accentColor = '#ffbb00';
      if (subwooferType === 'spl') accentColor = '#ff0055';
      if (subwooferType === 'sealed') accentColor = '#00aaff';

      capGrd.addColorStop(0, '#38383a');
      capGrd.addColorStop(0.3, '#1c1c1e');
      capGrd.addColorStop(0.85, '#050506');
      capGrd.addColorStop(0.98, accentColor);
      capGrd.addColorStop(1, '#000000');
      
      ctx.fillStyle = capGrd;
      ctx.beginPath();
      ctx.arc(capX, capY, capRadius, 0, Math.PI * 2);
      ctx.fill();

      // Brand/emblem in the center dust cap
      ctx.fillStyle = playing ? `rgba(255, 255, 255, ${0.1 + bass * 0.9})` : 'rgba(255, 255, 255, 0.15)';
      ctx.font = 'bold 8px Inter';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, capX, capY);
      
      // Draw dynamic shockwave rings around the subwoofer when pushing heavily
      if (playing && bass > 0.45) {
        ctx.strokeStyle = `rgba(239, 68, 68, ${(1 - bass) * 0.5})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x, y, radius + 15 + (bass * 35), 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw custom designation labels
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.font = '6px monospace';
      ctx.fillText(label, x, y + capRadius + 14);
    };

    // Subwoofer Reflex Box Port Renderer
    const drawPort = (
      ctx: CanvasRenderingContext2D,
      x: number,
      y: number,
      bass: number,
      playing: boolean
    ) => {
      const portWidth = 44;
      const portHeight = 12;
      const rx = x - portWidth / 2;
      const ry = y - portHeight / 2;

      // Dark tube interior
      ctx.fillStyle = '#050506';
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      
      // Draw port slot
      ctx.beginPath();
      ctx.roundRect(rx, ry, portWidth, portHeight, 2);
      ctx.fill();
      ctx.stroke();

      if (playing && bass > 0.2) {
        // Red port glow matching pressure
        ctx.fillStyle = `rgba(239, 68, 68, ${bass * 0.25})`;
        ctx.beginPath();
        ctx.roundRect(rx, ry, portWidth, portHeight, 2);
        ctx.fill();

        // Draw physical wind/displacement lines pushing out of the port!
        ctx.strokeStyle = `rgba(239, 68, 68, ${bass * 0.6})`;
        ctx.lineWidth = 1;
        const lineOffset = (Date.now() / 25) % 15;
        
        ctx.beginPath();
        // Leftward wind
        ctx.moveTo(rx - 5 - lineOffset, ry + 2);
        ctx.lineTo(rx - 15 - lineOffset, ry + 2);
        
        // Rightward wind
        ctx.moveTo(rx + portWidth + 5 + lineOffset, ry + 10);
        ctx.lineTo(rx + portWidth + 15 + lineOffset, ry + 10);

        // Dynamic center wind
        ctx.moveTo(x - 5, ry - 3 - lineOffset);
        ctx.lineTo(x, ry - 12 - lineOffset);
        ctx.moveTo(x + 5, ry - 3 - lineOffset);
        ctx.lineTo(x + 10, ry - 12 - lineOffset);

        ctx.stroke();
      }

      ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.font = '5px monospace';
      ctx.fillText('REFLEX PORT', x, y + 14);
    };

    draw();
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [analyser, isPlaying, mode, subwooferType, cabinRattle, rattleIntensity]);

  return (
    <div 
      ref={containerRef}
      style={{ transition: 'transform 0.05s ease-out' }}
      className="w-full h-56 bg-[#040405] overflow-hidden relative border-2 border-red-500/20 shadow-2xl flex flex-col justify-between"
    >
      {/* Top Banner Status Bar */}
      <div className="w-full bg-[#0a0a0df2] border-b border-red-950/40 px-4 py-1.5 flex justify-between items-center z-10">
        <span className="text-[7.5px] font-black text-red-500 tracking-widest uppercase flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 bg-red-600 rounded-full animate-ping"></span>
          ACTIVE CABIN EMULATION: {subwooferType.toUpperCase()} SUB-CABINET
        </span>
        <div className="flex gap-2">
          {cabinRattle && (
            <span className="text-[7px] bg-yellow-900/40 text-yellow-500 px-1.5 py-0.2 border border-yellow-600/20 font-mono tracking-tighter">
              CHASSIS_RATTLE: ACTIVE
            </span>
          )}
          <span className="text-[7.5px] bg-[#0c0c0f] text-gray-400 px-2 py-0.5 border border-white/5 font-mono">
            DISPLACEMENT ENGINE v4.2
          </span>
        </div>
      </div>

      {/* Main Drawing Stage */}
      <canvas 
        ref={canvasRef} 
        width={800} 
        height={224} 
        className="w-full flex-grow block"
      />
      
      {!isPlaying && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 pointer-events-none gap-2">
          <i className="fas fa-satellite-dish text-red-500/30 text-xl animate-pulse"></i>
          <span className="text-red-500/40 text-[9px] tracking-[0.4em] font-black uppercase">
            CABIN SUBWOOFERS DISENGAGED // STREAM PREVIEW TO ENGAGE
          </span>
        </div>
      )}
    </div>
  );
};

export default Visualizer;
