import cors from "cors";
import express from "express";
import http from "http";
import { Server } from "socket.io";
import { env } from "./config.js";
import { gameRouter } from "./routes/gameRoutes.js";
import { playerRouter } from "./routes/playerRoutes.js";
import { registerSocketHandlers } from "./socket.js";
import { gameService } from "./services/gameService.js";
import { playerRegistryService } from "./services/playerRegistryService.js";

const app = express();
app.use((req, res, next) => {
  console.log("[CORS] Incoming", {
    origin: req.headers.origin,
    path: req.path,
  });
  next();
});

app.use(
  cors({
    origin: env.clientUrl,
    credentials: true,
  })
);
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok", time: Date.now() });
});

app.use("/api", gameRouter);
app.use("/api", playerRouter);

app.use(
  (
    error: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    res.status(500).json({ message: error.message });
  }
);

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: env.clientUrl },
});

registerSocketHandlers(io);

playerRegistryService
  .initialize()
  .catch((error: unknown) =>
    console.warn("[backend] Failed to initialize player registry", error)
  );

gameService
  .restoreLatestGame()
  .catch((error: unknown) =>
    console.error("[backend] Failed to restore game", error)
  )
  .finally(() => {
    // -------------------------------
    // FIXED: Cloud Run requires PORT
    // -------------------------------
    const port = process.env.PORT || env.port || 8080;

    server.listen(port, () => {
      console.log(`[backend] listening on port ${port}`);
    });
  });
