import type { ThemeId } from './store';

export interface Theme {
  id: ThemeId;
  /** board surface */
  base: string;
  base2: string;
  grain: number;
  grainTint: string;
  frame: string;
  frameInner: string;
  line: string;
  lineWidth: number;
  lineGlow?: string;
  point: string;
  pointRing: string;
  target: string;
  capture: string;
  select: string;
  motif: 'none' | 'kolam' | 'temple' | 'village' | 'neon' | 'gold';
  motifColor: string;
}

export const THEMES: Theme[] = [
  {
    id: 'teak', base: '#4a2312', base2: '#2a130a', grain: 0, grainTint: '#2a1206', frame: '#3b1d0b', frameInner: '#a8806a',
    line: '#f3e6d4', lineWidth: 3, point: '#fbf4ea', pointRing: '#6b3a22', target: '#8fe3c2', capture: '#ff6b4a', select: '#ffffff',
    motif: 'gold', motifColor: '#c9a48f',
  },
  {
    id: 'minimal', base: '#f4f1ea', base2: '#e6e1d6', grain: 0, grainTint: '#000', frame: '#d9d3c6', frameInner: '#ffffff',
    line: '#3d3a35', lineWidth: 2, point: '#3d3a35', pointRing: '#f4f1ea', target: '#2f7d6b', capture: '#d1432b', select: '#1d1b18',
    motif: 'none', motifColor: '#c9c2b4',
  },
  {
    id: 'temple', base: '#b8742e', base2: '#7c3f16', grain: 0, grainTint: '#3b1606', frame: '#5a1a12', frameInner: '#e0a080',
    line: '#fff3e8', lineWidth: 3, point: '#ffffff', pointRing: '#8f2d1e', target: '#8fe3c2', capture: '#ff5533', select: '#ffffff',
    motif: 'temple', motifColor: '#f6d9c8',
  },
  {
    id: 'dark', base: '#1c1a1f', base2: '#0d0c10', grain: 0, grainTint: '#000', frame: '#09080b', frameInner: '#3d6b5c',
    line: '#9fd8c3', lineWidth: 2.4, point: '#d9f5ea', pointRing: '#16302a', target: '#3fbf8f', capture: '#ff6a55', select: '#ffffff',
    motif: 'gold', motifColor: '#3d6b5c',
  },
  {
    id: 'village', base: '#6e4a2e', base2: '#4a301c', grain: 0, grainTint: '#4a2f18', frame: '#5d3b20', frameInner: '#d6b48a',
    line: '#fbf3e4', lineWidth: 3.4, point: '#fbf3e4', pointRing: '#6b4527', target: '#8fe3c2', capture: '#ff6a3d', select: '#ffffff',
    motif: 'kolam', motifColor: '#f6ead2',
  },
  {
    id: 'neon', base: '#0b0b1e', base2: '#050512', grain: 0, grainTint: '#000', frame: '#05050f', frameInner: '#3cf2ff',
    line: '#3cf2ff', lineWidth: 2.2, lineGlow: '#3cf2ff', point: '#ff4fd8', pointRing: '#1b0d2a', target: '#b7ff5a', capture: '#ff3b6b', select: '#ffffff',
    motif: 'neon', motifColor: '#ff4fd8',
  },
];

export const themeById = (id: ThemeId) => THEMES.find((t) => t.id === id) ?? THEMES[0];
