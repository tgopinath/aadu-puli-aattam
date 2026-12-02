/// <reference lib="webworker" />
import { GameState, getRules, makeCtx } from '../engine/rules';
import { Difficulty, chooseMove } from './ai';

interface Req {
  id: number;
  rulesId: string;
  state: GameState;
  difficulty: Difficulty;
}

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, rulesId, state, difficulty } = e.data;
  try {
    const ctx = makeCtx(getRules(rulesId));
    const res = chooseMove(ctx, state, difficulty);
    (self as unknown as Worker).postMessage({ id, ok: true, ...res });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, ok: false, error: String(err) });
  }
};
