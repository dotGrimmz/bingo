import type { Server } from 'socket.io';
import { gameService } from './services/gameService';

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
    socket.on('host:register', ({ gameCode }: RegisterHostPayload) => {
      const game = gameService.getGame(gameCode);
      if (!game) return;
      game.hostSocketId = socket.id;
      socket.join(gameCode);
    });

    socket.on('player:join', ({ gameCode, playerName }: JoinGamePayload, callback) => {
      try {
        const player = gameService.joinGame(gameCode, playerName);
        socket.join(gameCode);
        io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
        callback?.({ ok: true, player });
      } catch (error) {
        callback?.({ ok: false, message: (error as Error).message });
      }
    });

    socket.on('display:join', ({ gameCode }: { gameCode: string }, callback) => {
      try {
        if (!gameService.getGame(gameCode)) {
          throw new Error('Game not found');
        }
        socket.join(gameCode);
        callback?.({ ok: true });
        socket.emit('game:update', gameService.getPublicState(gameCode));
      } catch (error) {
        callback?.({ ok: false, message: (error as Error).message });
      }
    });

    socket.on('round:call-next', ({ gameCode }: { gameCode: string }) => {
      try {
        const call = gameService.callNextNumber(gameCode);
        io.to(gameCode).emit('round:call', call);
      } catch (error) {
        socket.emit('error', (error as Error).message);
      }
    });

    socket.on('round:start', ({ gameCode }: { gameCode: string }) => {
      try {
        const round = gameService.startRound(gameCode);
        io.to(gameCode).emit('round:started', round);
        io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
      } catch (error) {
        socket.emit('error', (error as Error).message);
      }
    });

    socket.on('round:end', ({ gameCode }: { gameCode: string }) => {
      try {
        const round = gameService.finishRound(gameCode);
        io.to(gameCode).emit('round:ended', round);
        io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
      } catch (error) {
        socket.emit('error', (error as Error).message);
      }
    });

    socket.on('bingo:submit', ({ gameCode, claim }: SubmitBingoPayload, callback) => {
      try {
        const winner = gameService.submitBingo(gameCode, claim);
        io.to(gameCode).emit('bingo:update', { winner, valid: Boolean(winner) });
        io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
        if (winner) {
          try {
            const round = gameService.finishRound(gameCode);
            io.to(gameCode).emit('round:ended', round);
            io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
          } catch (finishError) {
            console.error('[socket] Failed to finish round after bingo', finishError);
          }
        }
        callback?.({ ok: Boolean(winner) });
      } catch (error) {
        callback?.({ ok: false, message: (error as Error).message });
      }
    });

    socket.on('game:set-payout', ({ gameCode, payout }: { gameCode: string; payout: number }, callback) => {
      try {
        const game = gameService.setPayout(gameCode, payout);
        io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
        callback?.({ ok: true, payout: game.payout });
      } catch (error) {
        callback?.({ ok: false, message: (error as Error).message });
      }
    });

    socket.on('disconnecting', () => {
      const rooms = Array.from(socket.rooms).filter((room) => room !== socket.id);
      rooms.forEach((gameCode) => {
        io.to(gameCode).emit('game:update', gameService.getPublicState(gameCode));
      });
    });
  });
}
