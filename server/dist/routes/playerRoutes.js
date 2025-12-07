import { Router } from 'express';
import { StatusCodes } from 'http-status-codes';
import { playerRegistryService } from '../services/playerRegistryService.js';
export const playerRouter = Router();
playerRouter.get('/players', (_req, res) => {
    const players = playerRegistryService.list();
    res.status(StatusCodes.OK).json(players);
});
playerRouter.post('/players', async (req, res) => {
    try {
        const { name } = req.body ?? {};
        const profile = await playerRegistryService.addPlayer(String(name ?? ''));
        res.status(StatusCodes.CREATED).json(profile);
    }
    catch (error) {
        res.status(StatusCodes.BAD_REQUEST).json({ message: error.message });
    }
});
playerRouter.post('/players/:id/win', async (req, res) => {
    try {
        const { id } = req.params;
        const profile = await playerRegistryService.recordWin(id);
        res.status(StatusCodes.OK).json(profile);
    }
    catch (error) {
        res.status(StatusCodes.BAD_REQUEST).json({ message: error.message });
    }
});
