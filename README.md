# Aadu Puli Aattam — ஆடு புலி ஆட்டம்

The traditional Tamil goat-and-tiger strategy game: web/PWA app, Node game server, one TypeScript codebase.

## What's in it

| Area | Status |
| --- | --- |
| Rules engine (23-point board, configurable variants) | `src/engine` — pure, shared by client, AI and server |
| AI: Easy / Medium / Hard / Expert (negamax, alpha-beta, transposition table, move ordering, iterative deepening) | `src/ai`, runs in a Web Worker |
| Play vs computer, pass-and-play, daily challenge | done |
| Online: random opponents, private rooms (code + invite link), rematch, reactions, reconnect, forfeit after a minute away | `api/game.ts`, `server/logic.ts`, `src/ui/online.ts` |
| Leaderboards: this week and this month (win 3 pts, draw 1; ISO week / calendar month, UTC) and all-time Elo; Global / Tamil Nadu / India / World | `server/logic.ts` `score()` + `addToPeriod()`, Firestore `apa_users` and `apa_periods/{w2026-51 or m2026-12}/players/{uid}` |
| 10-lesson interactive tutorial, English / Tamil / Hindi | `src/ui/Tutorial.tsx`, `src/ui/i18n.ts` |
| 6 board themes, original SVG tiger/goat art, animations, synthesized sound + music | `src/ui` |
| XP, levels, 10 achievements, daily login reward, stats, history | `src/ui/store.ts` (on device) |
| Accessibility: 44 px targets, screen-reader labels, keyboard play, reduced motion, haptics toggle | done |
| Accounts: Firebase Auth (email/password, Google); guests are anonymous users and keep their progress when they sign up | `src/ui/auth.ts`, `src/ui/Social.tsx` |
| Friends: add by username, accept/decline, online presence, live challenges, head-to-head record | `server/logic.ts`, `api/game.ts` |
| Not built yet | Apple sign-in, password reset, tournaments, admin dashboard, Postgres |

### Rules (traditional default)
3 tigers start on points 0, 3, 4. Goats move first and place one per turn; they can't move until all 15 are placed. Tigers step along a line or jump one adjacent goat to the empty point directly beyond it on the same line. Goats win when no tiger can move. Tigers win at 5 captures. Draw on threefold repetition or 80 plies without a capture once everything is placed. Variants: chain captures, tigers placed by player, goats move while placing, 7-capture long game, and **Bagh Chal** from Nepal (5×5 board with the alquerque diagonals, 4 tigers on the corners, 20 goats, 5 captures win), and the **small triangle** (Huli-Mane Ata from Hampi, Karnataka: a 10-point triangle, 1 tiger on the apex, 5 goats placed before they move, 2 captures win since 3 goats can never trap the tiger, 40-ply no-capture draw; source: R. Vasantha 2003, *Board Game Studies* 6, pp. 27–28, as catalogued by Ludii) (`VARIANTS` in `src/engine/rules.ts`, boards in `src/engine/board.ts`). Pick one under Rule variant for games against the computer or pass-and-play. Private online rooms can be created on the Tamil board or the Bagh Chal board; quick match and friend challenges use the Tamil board. Online rooms do not offer the small triangle yet.

## Stack

- **Web app**: React + Vite PWA, hosted on Vercel.
- **Online play**: Firebase. Firestore pushes live room updates to both players; Firebase Auth handles guests (anonymous), email/password and Google.
- **Server**: one Vercel function, `api/game.ts`. Every move, resign, rematch, matchmaking, friend request and challenge goes through it, runs inside a Firestore transaction, and is validated with the same rules engine (`server/logic.ts`). Clients can only read; `firestore.rules` blocks client writes except a user's own presence heartbeat.

## Develop

```bash
npm install
npm run dev        # offline modes work with no setup
npm test           # engine, AI and server-logic tests
npx vercel dev     # full stack locally, needs the env vars below
```

## Environment

| Variable | Where | Value |
| --- | --- | --- |
| `VITE_FIREBASE_CONFIG` | Vercel (all envs) | the web app `firebaseConfig` object as one-line JSON (public) |
| `FIREBASE_SERVICE_ACCOUNT` | Vercel (secret) | the service-account key JSON (or base64 of it) |

Firebase project: the shared **gopinath-apps** project (also used by Boost, Kolam and Kalvi). This game keeps all its data in `apa_*` collections so it never touches the other apps' `users` or `boostRooms` data.

Console setup: Authentication → enable Anonymous, Email/Password, Google; add the Vercel domain under Authentication → Settings → Authorized domains.

Security rules: `firestore.rules` holds only this game's block. `npm run rules:deploy` reads the project's LIVE rules, inserts or replaces just that block, saves the previous rules to `.rules-backup.txt`, and publishes. Use `npm run rules:deploy -- --dry` to preview. It needs `firebase-service-account.json` (git-ignored).

## Deploy

```bash
npx vercel --prod
```

## Android and iOS

Wrap the built app with Capacitor (config in `capacitor.config.json`):

```bash
npm i @capacitor/core @capacitor/cli @capacitor/android @capacitor/ios
npm run build && npx cap add android && npx cap add ios && npx cap sync
npx cap open android   # Generate Signed Bundle (AAB) / APK
npx cap open ios       # Product > Archive
```

The native apps call the Vercel API, so point `/api/game` at your Vercel URL for those builds.

## Data model (Firestore)

- `users/{uid}`: display, avatar, region, username, friends / incoming / outgoing, h2h records, rating and win counters, lastSeen (presence), matchRoom.
- `usernames/{name}`: `{ uid }`, which keeps usernames unique.
- `rooms/{code}`: seats, move history, status, forced result, rematch votes, last reaction.
- `invites/{code}`: friend challenges.
- `queue/main`: the one waiting player for random matchmaking.
- `apa_periods/{key}/players/{uid}`: weekly (`w2026-51`) and monthly (`m2026-12`) points rows, written by the API when a game is scored. Needs the `apa leaderboards` rules sub-block deployed (clients read only).
