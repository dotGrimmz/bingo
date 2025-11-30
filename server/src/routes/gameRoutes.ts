import { Router } from 'express';
import { StatusCodes } from 'http-status-codes';
import { gameService } from '../services/gameService';

export const gameRouter = Router();

gameRouter.post('/games', async (req, res) => {
  try {
    const { hostSocketId } = req.body ?? {};
    const game = await gameService.createGame(hostSocketId);
    res.status(StatusCodes.OK).json({ code: game.code });
  } catch (error) {
    res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({ message: (error as Error).message });
  }
});

gameRouter.post('/games/:code/join', (req, res) => {
  try {
    const { code } = req.params;
    const { playerName } = req.body ?? {};

    if (!playerName) {
      return res.status(StatusCodes.BAD_REQUEST).json({ message: 'playerName is required' });
    }

    const player = gameService.joinGame(code, playerName);
    res.status(StatusCodes.OK).json(player);
  } catch (error) {
    res.status(StatusCodes.BAD_REQUEST).json({ message: (error as Error).message });
  }
});

gameRouter.post('/games/:code/start', (req, res) => {
  try {
    const { code } = req.params;
    const round = gameService.startRound(code);
    res.status(StatusCodes.OK).json(round);
  } catch (error) {
    res.status(StatusCodes.BAD_REQUEST).json({ message: (error as Error).message });
  }
});

gameRouter.post('/games/:code/call', (req, res) => {
  try {
    const { code } = req.params;
    const call = gameService.callNextNumber(code);
    res.status(StatusCodes.OK).json(call);
  } catch (error) {
    res.status(StatusCodes.BAD_REQUEST).json({ message: (error as Error).message });
  }
});

gameRouter.post('/games/:code/bingo', (req, res) => {
  try {
    const { code } = req.params;
    const winner = gameService.submitBingo(code, req.body);
    if (!winner) {
      return res.status(StatusCodes.ACCEPTED).json({ valid: false });
    }

    res.status(StatusCodes.OK).json({ valid: true, winner });
  } catch (error) {
    res.status(StatusCodes.BAD_REQUEST).json({ message: (error as Error).message });
  }
});

gameRouter.post('/games/:code/end', (req, res) => {
  try {
    const { code } = req.params;
    const round = gameService.finishRound(code);
    res.status(StatusCodes.OK).json(round);
  } catch (error) {
    res.status(StatusCodes.BAD_REQUEST).json({ message: (error as Error).message });
  }
});

gameRouter.get('/games/live', async (_req, res) => {
  try {
    const restored = await gameService.restoreLatestGame();
    if (!restored) {
      return res.status(StatusCodes.NOT_FOUND).json({ message: 'No games available' });
    }
    const state = gameService.getPublicState(restored.code);
    res.status(StatusCodes.OK).json(state);
  } catch (error) {
    res.status(StatusCodes.NOT_FOUND).json({ message: (error as Error).message });
  }
});

gameRouter.get('/games/:code', (req, res) => {
  try {
    const { code } = req.params;
    const state = gameService.getPublicState(code);
    res.status(StatusCodes.OK).json(state);
  } catch (error) {
    res.status(StatusCodes.NOT_FOUND).json({ message: (error as Error).message });
  }
});
