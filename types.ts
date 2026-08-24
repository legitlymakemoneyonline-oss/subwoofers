export interface AudioFileInfo {
  name: string;
  size: number;
  type: string;
  duration: number;
  buffer: AudioBuffer;
  isEmulated?: boolean;
}

export type SubwooferType = 'sealed' | 'ported' | 'rattle' | 'spl';

export interface ProcessingOptions {
  bassBoost: number; // in dB
  gain: number; // output multiplier
  sampleRate: number;
  subwooferType: SubwooferType;
  cabinRattle: boolean; // Simulates physical vibration of the screen/car cabin
  rattleIntensity: number; // 0 to 1
  crossoverFreq: number; // crossover frequency in Hz
  surround3D?: boolean; // Toggles spatial 3D surround matrix
  surroundWidth?: number; // 0 to 1.5 separation factor
  dualWoofers?: boolean; // Toggles left/right independent active sub drivers
  rattleSpeed?: number; // Speed multiplier for driver excursions
}

export enum AppState {
  IDLE = 'IDLE',
  LOADING = 'LOADING',
  LOADED = 'LOADED',
  PROCESSING = 'PROCESSING',
  EXPORTING = 'EXPORTING',
  ERROR = 'ERROR'
}
