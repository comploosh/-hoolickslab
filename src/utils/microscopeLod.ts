export interface MicroscopeDepthStage {
  stage: 1 | 2 | 3 | 4 | 5;
  label: string;
  minZoom: number;
  targetZoom: number;
}

export const MICROSCOPE_DEPTH_STAGES: readonly MicroscopeDepthStage[] = [
  { stage: 1, label: 'מקרו', minZoom: 15, targetZoom: 25 },
  { stage: 2, label: 'ממברנה', minZoom: 45, targetZoom: 60 },
  { stage: 3, label: 'אברונים', minZoom: 80, targetZoom: 100 },
  { stage: 4, label: 'גרעין', minZoom: 125, targetZoom: 145 },
  { stage: 5, label: 'DNA וקוונטים', minZoom: 165, targetZoom: 195 },
] as const;

export interface MicroscopeDetailState {
  zoom: number;
  stage: 1 | 2 | 3 | 4 | 5;
  stageLabel: string;
  membraneAlpha: number;
  organellesAlpha: number;
  nucleusAlpha: number;
  quantumDnaAlpha: number;
}

function ramp(zoom: number, start: number, full: number): number {
  if (zoom <= start) return 0;
  if (zoom >= full) return 1;
  return (zoom - start) / (full - start);
}

export function getMicroscopeDetailState(zoom: number): MicroscopeDetailState {
  const z = Math.max(15, Math.min(200, Number.isFinite(zoom) ? zoom : 80));

  let active = MICROSCOPE_DEPTH_STAGES[0];
  for (const st of MICROSCOPE_DEPTH_STAGES) {
    if (z >= st.minZoom) {
      active = st;
    }
  }

  return {
    zoom: z,
    stage: active.stage,
    stageLabel: active.label,
    membraneAlpha: ramp(z, 35, 65),
    organellesAlpha: ramp(z, 70, 105),
    nucleusAlpha: ramp(z, 115, 150),
    quantumDnaAlpha: ramp(z, 155, 190),
  };
}
