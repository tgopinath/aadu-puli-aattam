import { useCallback, useEffect, useRef } from 'react';
import type { Difficulty } from '../ai/ai';
import type { GameState, Move } from '../engine/rules';

/** Runs the AI in a Web Worker so the board keeps animating at full frame rate. */
export function useAiWorker() {
  const worker = useRef<Worker | null>(null);
  const pending = useRef(new Map<number, (m: Move | null) => void>());
  const seq = useRef(0);

  useEffect(() => {
    const w = new Worker(new URL('../ai/worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e) => {
      const { id, ok, move } = e.data;
      const cb = pending.current.get(id);
      pending.current.delete(id);
      cb?.(ok ? move : null);
    };
    worker.current = w;
    return () => {
      w.terminate();
      pending.current.clear();
    };
  }, []);

  return useCallback((rulesId: string, state: GameState, difficulty: Difficulty) => {
    return new Promise<Move | null>((resolve) => {
      const id = ++seq.current;
      pending.current.set(id, resolve);
      // history/seen are not needed by the search
      worker.current?.postMessage({ id, rulesId, difficulty, state: { ...state, history: [], seen: {} } });
    });
  }, []);
}
