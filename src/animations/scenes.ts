import type { AnimationIntensity, AnimationType } from './types';
import { startHarvestScene } from './harvestScene';
import { startCarolScene } from './carolScene';

export interface Scene {
  stop(): void;
}

export type SceneStarter = (canvas: HTMLCanvasElement, options: { intensity: AnimationIntensity; wind?: () => number }) => Scene;

/**
 * Theme scenes written as plain canvas code. Unlike the other animations they
 * need no React, so the projection window plays them as well as the main one.
 */
export const CANVAS_SCENES: Partial<Record<NonNullable<AnimationType>, SceneStarter>> = {
  harvest: (canvas, options) => startHarvestScene(canvas, { palette: 'gold', ...options }),
  'harvest-fields': (canvas, options) => startHarvestScene(canvas, { palette: 'fields', ...options }),
  'carol-night': startCarolScene,
};
