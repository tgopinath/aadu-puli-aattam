import type { Move, Side } from '../engine/rules';

export const REACTIONS = ['👏', '😮', '😂', '🐯', '🐐', '🙏', '🔥', 'GG'];

export const REGIONS = ['tamilnadu', 'india', 'world'] as const;
export type Region = (typeof REGIONS)[number];

export interface LeaderRow {
  pid: string;
  name: string;
  region: Region;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  tigerWins: number;
  goatWins: number;
  updated: number;
}

/** Sent with every seat request so online results count toward the leaderboard. */
export interface Ident {
  pid?: string;
  region?: Region;
}

export interface PublicUser {
  id: string;
  username: string;
  display: string;
  avatar: string;
  online: boolean;
  /** your record against this friend */
  record: { w: number; l: number; d: number };
}

export interface Me {
  id: string;
  username: string;
  display: string;
  avatar: string;
  region: Region;
  google: boolean;
}

export type ClientMsg =
  | { t: 'hello'; token: string | null }
  | { t: 'challenge'; friendId: string; side: Side | 'random' }
  | { t: 'declineChallenge'; room: string }
  | ({ t: 'create'; name: string; side: Side | 'random'; rulesId?: string } & Ident)
  | ({ t: 'join'; room: string; name: string } & Ident)
  | ({ t: 'quick'; name: string } & Ident)
  | { t: 'cancelQuick' }
  | { t: 'resume'; room: string; token: string }
  | { t: 'move'; move: Move; ply: number }
  | { t: 'resign' }
  | { t: 'rematch' }
  | { t: 'react'; emoji: string }
  | { t: 'leave' };

export interface SeatInfo {
  name: string;
  online: boolean;
}

export type ErrorCode = 'noRoom' | 'roomFull' | 'notYourTurn' | 'illegal' | 'gameOver' | 'waiting' | 'rate' | 'bad' | 'notFriends' | 'friendOffline' | 'signIn';

export type ServerMsg =
  | { t: 'joined'; room: string; side: Side; token: string; rulesId: string }
  | {
      t: 'state';
      room: string;
      game: number;
      /** Board/rules the room was created on (private rooms may pick Bagh Chal). */
      rulesId?: string;
      history: Move[];
      forced: { winner: Side; reason: 'resign' | 'disconnect' } | null;
      players: { tiger: SeatInfo | null; goat: SeatInfo | null };
    }
  | { t: 'queued' }
  | { t: 'hello'; userId: string | null }
  | { t: 'challenged'; room: string; from: { id: string; display: string; avatar: string }; side: Side }
  | { t: 'challengeDeclined'; by: string }
  | { t: 'friendsChanged' }
  | { t: 'error'; code: ErrorCode }
  | { t: 'reaction'; side: Side; emoji: string }
  | { t: 'opponentAway'; seconds: number }
  | { t: 'rematchRequested' };
