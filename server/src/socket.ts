import type { Server } from 'socket.io';
import { gameService } from './services/gameService.js';

interface RegisterHostPayload {
  gameCode: string;
}

interface JoinGamePayload {
  gameCode: string;
  playerName: string;
}

interface SubmitBingoPayload {
  gameCode: string;
  claim: {
    playerId: string;
    pattern: string;
    markedTiles: boolean[][];
  };
}

export function registerSocketHandlers(io: Server) {
  io.on('connection', (socket) => {
    const logEvent = (event: string, details?: Record<string, unknown>) => {
      console.log(`[socket] ${event}`, { socketId: socket.id, ...(details ?? {}) });
    };

    logEvent('connection', { rooms: Array.from(socket.rooms) });

    socket.on('host:register', ({ gameCode }: RegisterHostPayload) => {
      const game = gameService.getGame(gameCode);
      if (!game) return;
      game.hostSocketId = socket.id;
      socket.join(gameCode);
      logEvent('host:register', { gameCode });
    });

    socket.on('player:join', ({ gameCode, playerName }: JoinGamePayload, callback) => {
      try {
        const player = gameService.joinGame(gameCode, playerName);
        socket.join(gameCode);
        logEvent('player:join', { gameCode, playerName, playerId: player.id });
        io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
        callback?.({ ok: true, player });
      } catch (error) {
        logEvent('player:join:error', { gameCode, playerName, error: (error as Error).message });
        callback?.({ ok: false, message: (error as Error).message });
      }
    });

    socket.on('display:join', ({ gameCode }: { gameCode: string }, callback) => {
      try {
        if (!gameService.getGame(gameCode)) {
          throw new Error('Game not found');
        }
        socket.join(gameCode);
        logEvent('display:join', { gameCode });
        callback?.({ ok: true });
        socket.emit('game:update', gameService.getPublicState(gameCode));
      } catch (error) {
        logEvent('display:join:error', { gameCode, error: (error as Error).message });
        callback?.({ ok: false, message: (error as Error).message });
      }
    });

    socket.on('round:call-next', ({ gameCode }: { gameCode: string }) => {
      try {
        const call = gameService.callNextNumber(gameCode);
        logEvent('round:call-next', { gameCode, call });
        io.to(gameCode).emit('round:call', call);
      } catch (error) {
        logEvent('round:call-next:error', { gameCode, error: (error as Error).message });
        socket.emit('error', (error as Error).message);
      }
    });

    socket.on('round:start', ({ gameCode }: { gameCode: string }) => {
      try {
        const round = gameService.startRound(gameCode);
        logEvent('round:start', { gameCode, roundId: round.id });
        io.to(gameCode).emit('round:started', round);
        io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
      } catch (error) {
        logEvent('round:start:error', { gameCode, error: (error as Error).message });
        socket.emit('error', (error as Error).message);
      }
    });

    socket.on('round:end', ({ gameCode }: { gameCode: string }) => {
      try {
        const round = gameService.finishRound(gameCode);
        logEvent('round:end', { gameCode, roundId: round.id });
        io.to(gameCode).emit('round:ended', round);
        io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
      } catch (error) {
        logEvent('round:end:error', { gameCode, error: (error as Error).message });
        socket.emit('error', (error as Error).message);
      }
    });

    socket.on('bingo:submit', ({ gameCode, claim }: SubmitBingoPayload, callback) => {
      try {
        const winner = gameService.submitBingo(gameCode, claim);
        logEvent('bingo:submit', { gameCode, playerId: claim.playerId, valid: Boolean(winner) });
        io.to(gameCode).emit('bingo:update', { winner, valid: Boolean(winner) });
        io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
        if (winner) {
          try {
            const round = gameService.finishRound(gameCode);
            logEvent('round:autofinish', { gameCode, roundId: round.id });
            io.to(gameCode).emit('round:ended', round);
            io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
          } catch (finishError) {
            console.error('[socket] Failed to finish round after bingo', finishError);
          }
        }
        callback?.({ ok: Boolean(winner) });
      } catch (error) {
        logEvent('bingo:submit:error', { gameCode, playerId: claim.playerId, error: (error as Error).message });
        callback?.({ ok: false, message: (error as Error).message });
      }
    });

    socket.on('game:set-payout', ({ gameCode, payout }: { gameCode: string; payout: number }, callback) => {
      try {
        const game = gameService.setPayout(gameCode, payout);
        logEvent('game:set-payout', { gameCode, payout });
        io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
        callback?.({ ok: true, payout: game.payout });
      } catch (error) {
        logEvent('game:set-payout:error', { gameCode, payout, error: (error as Error).message });
        callback?.({ ok: false, message: (error as Error).message });
      }
    });

    socket.on('disconnecting', () => {
      const rooms = Array.from(socket.rooms).filter((room) => room !== socket.id);
      logEvent('disconnecting', { rooms });
      rooms.forEach((gameCode) => {
        try {
          const state = gameService.getPublicState(gameCode);
          io.to(gameCode).emit('game:update', state);
        } catch (error) {
          logEvent('disconnecting:skip', { gameCode, error: (error as Error).message });
        }
      });
    });
  });
}
