
  # Bingo Game UI Design

  This is a code bundle for Bingo Game UI Design. The original project is available at https://www.figma.com/design/QJYSwDYzzb3Q9bNOHCGu8J/Bingo-Game-UI-Design.

  ## Running the code

  Run `npm i` to install the dependencies.

  Run `npm run dev` to start the development server.

  ### Environment variables

  Copy `.env.example` to `.env` and fill in your Firebase project details (Anonymous Auth requires only the defaults). Add `VITE_API_BASE_URL` if your backend lives somewhere other than `http://localhost:4000/api`, and `VITE_SOCKET_URL` when the Socket.IO gateway is hosted somewhere other than `http://localhost:4000`. Vite exposes the values via `import.meta.env` and the backend reuses `PORT`/`CLIENT_URL`.

  ## Firebase Anonymous Auth

  The frontend automatically initializes Firebase + Anonymous Auth on load:

  - `src/lib/firebase.ts` bootstraps Firebase using your env vars.
  - `src/hooks/useAnonymousAuth.ts` signs users in anonymously if they lack a session, returning their UID and status.
  - `src/App.tsx` blocks rendering until `useAnonymousAuth` reports an authenticated state, ensuring every device has a persistent UID that future socket / API calls can rely on.

  Each device therefore receives a stable UID across refreshes, enabling socket event tracking and backend coordination without forcing the player through a login UI.

  ## Backend server scaffold

  A companion backend lives in `server/` and provides the future home for real-time game orchestration.

  ### Getting started

  1. `cd server`
  2. `npm install`
  3. `npm run dev` to boot an Express + Socket.IO server on port `4000` (configurable via `.env`).

  ### HTTP endpoints

  All routes are prefixed with `/api`.

  - `POST /api/games` &mdash; create a game and receive its six-character code.
  - `POST /api/games/:code/join` &mdash; register a player and receive their generated card payload.
  - `POST /api/games/:code/start` &mdash; begin a new round (clears previous calls/winners).
  - `POST /api/games/:code/call` &mdash; draw the next number from the shared bag.
  - `POST /api/games/:code/bingo` &mdash; submit a bingo claim (currently validates via placeholder logic).
  - `POST /api/games/:code/end` &mdash; mark the current round complete.
  - `GET /api/games/:code` &mdash; return a public-friendly snapshot (players, round data, call history).

  ### Socket events

  Socket.IO is pre-configured with namespaces for the three clients:

  - `host:register` &mdash; tie a host socket to a game room.
  - `player:join` &mdash; real-time join flow; broadcasts `game:update` to sync rosters.
  - `display:join` &mdash; allows the TV mode to subscribe to a room without taking host control.
  - `round:start`, `round:call-next`, `round:end` &mdash; orchestration events used by the host; they fan out `round:started`, `round:call`, and `round:ended`.
  - `bingo:submit` &mdash; players raise claims; `bingo:update` keeps every screen informed of winners.

  ### Firebase persistence

  The backend uses the Firebase Admin SDK (Firestore) to log game metadata, player joins, rounds, calls, and winners so you can analyze sessions later. Provide credentials by either:

  - Setting `GOOGLE_APPLICATION_CREDENTIALS` to the path of a Firebase service-account JSON file, or
  - Running `gcloud auth application-default login` (for local dev) so Application Default Credentials are available.

  Add the usual `PORT`/`CLIENT_URL` entries to `server/.env` (see `server/.env.example`) and restart `npm run dev` after any changes.
  
