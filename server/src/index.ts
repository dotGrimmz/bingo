import cors from 'cors';
import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import { env } from './config';
import { gameRouter } from './routes/gameRoutes';
import { playerRouter } from './routes/playerRoutes';
import { registerSocketHandlers } from './socket';
import { gameService } from './services/gameService';
import { playerRegistryService } from './services/playerRegistryService';

const app = express();
app.use((req, res, next) => {
  console.log('[CORS] Incoming', { origin: req.headers.origin, path: req.path });
  next();
});

app.use(
  cors({
    origin: env.clientUrl,
    credentials: true
  })
);
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', time: Date.now() });
});

app.use('/api', gameRouter);
app.use('/api', playerRouter);

app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(500).json({ message: error.message });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: env.clientUrl }
});

registerSocketHandlers(io);

playerRegistryService.initialize().catch((error) => console.warn('[backend] Failed to initialize player registry', error));

gameService
  .restoreLatestGame()
  .catch((error) => console.error('[backend] Failed to restore game', error))
  .finally(() => {
    server.listen(env.port, () => {
      console.log(`[backend] listening on port ${env.port}`);
    });
  });
