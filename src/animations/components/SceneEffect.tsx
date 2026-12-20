import { useEffect, useRef } from 'react';
import type { AnimationProps } from '../types';
import type { SceneStarter } from '../scenes';

/** Runs one of the canvas scenes. The scene sizes itself to the window, so width and height aren't needed. */
export function SceneEffect({ mouse, intensity, start }: AnimationProps & { start: SceneStarter }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const windRef = useRef(0);

  // Moving the mouse across the screen leans the scene a little that way
  useEffect(() => {
    windRef.current = mouse.isIdle ? 0 : ((mouse.x - window.innerWidth / 2) / window.innerWidth) * 0.25;
  }, [mouse]);

  useEffect(() => {
    const scene = start(canvasRef.current!, { intensity, wind: () => windRef.current });
    return () => scene.stop();
  }, [start, intensity]);

  return <canvas ref={canvasRef} className="absolute inset-0 pointer-events-none" style={{ zIndex: 1 }} />;
}
