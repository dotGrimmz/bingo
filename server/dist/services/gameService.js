import { randomUUID } from 'crypto';
import { firestore } from '../firebase.js';
import { playerRegistryService } from './playerRegistryService.js';
const LETTER_BUCKETS = [
    { letter: 'B', min: 1, max: 15 },
    { letter: 'I', min: 16, max: 30 },
    { letter: 'N', min: 31, max: 45 },
    { letter: 'G', min: 46, max: 60 },
    { letter: 'O', min: 61, max: 75 }
];
const GAME_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export class GameService {
    games = new Map();
    gamesCollection = firestore ? firestore.collection('games') : null;
    firestoreDisabled = !this.gamesCollection;
    hasLoadedFromFirestore = false;
    async createGame(hostSocketId) {
        await this.restoreLatestGame();
        const existing = this.getActiveOrPendingGame();
        if (existing) {
            if (hostSocketId) {
                existing.hostSocketId = hostSocketId;
                this.persist(this.saveGameSnapshot(existing));
            }
            return existing;
        }
        const code = this.generateGameCode().toUpperCase();
        const game = {
            code,
            createdAt: Date.now(),
            mode: 'classic',
            state: 'idle',
            payout: 0,
            hostSocketId,
            players: new Map(),
            rounds: []
        };
        this.games.clear();
        this.games.set(code, game);
        await this.saveGameSnapshot(game);
        return game;
    }
    getGame(code) {
        return this.games.get(code.toUpperCase());
    }
    joinGame(code, playerName) {
        const game = this.requireGame(code);
        const player = {
            id: randomUUID(),
            name: playerName,
            connectedAt: Date.now(),
            status: 'connected',
            card: this.generateBingoCard(),
            hasSubmittedBingo: false
        };
        game.players.set(player.id, player);
        this.persist(this.savePlayer(game.code, player));
        return player;
    }
    startRound(code) {
        const game = this.requireGame(code);
        const round = {
            id: randomUUID(),
            sequence: game.rounds.length + 1,
            calls: [],
            winners: [],
            startedAt: Date.now(),
            endedAt: null,
            status: 'active'
        };
        game.rounds.push(round);
        game.activeRoundId = round.id;
        game.state = 'active';
        this.persist(this.saveRound(game.code, round));
        this.persist(this.saveGameSnapshot(game));
        return round;
    }
    callNextNumber(code) {
        this.requireGame(code);
        const round = this.requireActiveRound(code);
        const usedNumbers = new Set(round.calls.map((call) => call.number));
        const availableNumbers = LETTER_BUCKETS.flatMap(({ min, max }) => Array.from({ length: max - min + 1 }, (_, idx) => min + idx)).filter((num) => !usedNumbers.has(num));
        if (!availableNumbers.length) {
            throw new Error('All numbers have been called this round.');
        }
        const number = availableNumbers[Math.floor(Math.random() * availableNumbers.length)];
        const bucket = LETTER_BUCKETS.find(({ min, max }) => number >= min && number <= max);
        const call = {
            letter: bucket.letter,
            number,
            timestamp: Date.now()
        };
        round.calls.unshift(call);
        this.persist(this.updateRoundCalls(code, round));
        return call;
    }
    submitBingo(code, claim) {
        const game = this.requireGame(code);
        const round = this.requireActiveRound(code);
        const player = this.requirePlayer(code, claim.playerId);
        if (player.hasSubmittedBingo) {
            throw new Error('Player already submitted a bingo this round.');
        }
        const isValid = this.validateBingoClaim(round, claim);
        if (!isValid) {
            return null;
        }
        player.hasSubmittedBingo = true;
        const placement = (round.winners.length + 1);
        const winner = {
            playerId: player.id,
            placement: placement > 3 ? 3 : placement,
            confirmed: false
        };
        round.winners.push(winner);
        this.persist(this.savePlayer(game.code, player));
        this.persist(this.saveRound(game.code, round));
        playerRegistryService.recordWin(player.name).catch((error) => {
            console.warn('[GameService] Failed to record win in registry', error);
        });
        return winner;
    }
    finishRound(code) {
        const round = this.requireActiveRound(code);
        round.endedAt = Date.now();
        round.status = 'complete';
        const game = this.requireGame(code);
        game.activeRoundId = undefined;
        game.state = 'complete';
        this.persist(this.saveRound(game.code, round));
        this.persist(this.saveGameSnapshot(game));
        return round;
    }
    getPublicState(code) {
        const game = this.requireGame(code);
        const round = game.activeRoundId
            ? game.rounds.find((r) => r.id === game.activeRoundId) ?? null
            : null;
        const calledNumbers = round
            ? new Set((round.calls ?? []).map((call) => call.number))
            : null;
        return {
            code: game.code,
            mode: game.mode,
            state: game.state,
            payout: game.payout,
            players: Array.from(game.players.values()).map((player) => ({
                id: player.id,
                name: player.name,
                status: player.status,
                totalWins: playerRegistryService.getWinsForName(player.name),
                readiness: this.calculatePlayerReadiness(player, calledNumbers)
            })),
            round: round ?? null
        };
    }
    requireGame(code) {
        const game = this.getGame(code);
        if (!game) {
            throw new Error(`Game ${code} not found`);
        }
        return game;
    }
    calculatePlayerReadiness(player, calledNumbers) {
        const base = {
            bestLineCompletion: 0,
            hotLines: 0,
            completedLines: 0
        };
        if (!player.card || !calledNumbers || calledNumbers.size === 0) {
            return base;
        }
        const numbers = player.card.numbers;
        if (!Array.isArray(numbers) || numbers.length === 0) {
            return base;
        }
        const sequences = [];
        const size = numbers.length;
        for (let row = 0; row < size; row++) {
            sequences.push(numbers[row]);
        }
        for (let col = 0; col < numbers[0].length; col++) {
            sequences.push(numbers.map((row) => row[col]));
        }
        const diagonalA = [];
        const diagonalB = [];
        for (let index = 0; index < size; index++) {
            diagonalA.push(numbers[index][index]);
            diagonalB.push(numbers[index][size - 1 - index]);
        }
        sequences.push(diagonalA, diagonalB);
        let bestLineCompletion = 0;
        let hotLines = 0;
        let completedLines = 0;
        const isMarked = (value) => value === 'FREE' || calledNumbers.has(value);
        for (const line of sequences) {
            const totalCells = line.length || 1;
            const matches = line.reduce((acc, value) => acc + (isMarked(value) ? 1 : 0), 0);
            const completion = matches / totalCells;
            bestLineCompletion = Math.max(bestLineCompletion, completion);
            const missing = totalCells - matches;
            if (missing === 0) {
                completedLines += 1;
            }
            else if (missing === 1) {
                hotLines += 1;
            }
        }
        return {
            bestLineCompletion: Math.min(1, Number(bestLineCompletion.toFixed(3))),
            hotLines,
            completedLines
        };
    }
    requireActiveRound(code) {
        const game = this.requireGame(code);
        if (!game.activeRoundId) {
            throw new Error('No active round for this game.');
        }
        const round = game.rounds.find((r) => r.id === game.activeRoundId);
        if (!round) {
            throw new Error('Active round is missing.');
        }
        if (round.status !== 'active') {
            throw new Error('Round is not active.');
        }
        return round;
    }
    requirePlayer(code, playerId) {
        const game = this.requireGame(code);
        const player = game.players.get(playerId);
        if (!player) {
            throw new Error('Player not found.');
        }
        return player;
    }
    generateGameCode() {
        let code = '';
        do {
            code = Array.from({ length: 6 })
                .map(() => GAME_CODE_ALPHABET[Math.floor(Math.random() * GAME_CODE_ALPHABET.length)])
                .join('');
        } while (this.games.has(code));
        return code;
    }
    generateBingoCard() {
        const numbers = Array.from({ length: 5 }, () => Array(5).fill(0));
        LETTER_BUCKETS.forEach(({ letter, min, max }, col) => {
            const columnNumbers = [];
            while (columnNumbers.length < 5) {
                const value = Math.floor(Math.random() * (max - min + 1)) + min;
                if (!columnNumbers.includes(value)) {
                    columnNumbers.push(value);
                }
            }
            for (let row = 0; row < 5; row++) {
                numbers[row][col] = row === 2 && col === 2 ? 'FREE' : columnNumbers[row];
            }
        });
        const marked = numbers.map((row, rowIndex) => row.map((_, colIndex) => rowIndex === 2 && colIndex === 2));
        return {
            id: randomUUID(),
            numbers,
            marked
        };
    }
    serializeCard(card) {
        if (!card) {
            return null;
        }
        const serializeMatrix = (matrix) => matrix.reduce((acc, row, index) => {
            acc[index] = row.map((value) => value);
            return acc;
        }, {});
        return {
            id: card.id,
            numbers: serializeMatrix(card.numbers),
            marked: serializeMatrix(card.marked)
        };
    }
    deserializeCard(raw) {
        if (!raw || typeof raw !== 'object') {
            return null;
        }
        const candidate = raw;
        const parseMatrix = (source) => {
            if (!source) {
                return null;
            }
            return Object.keys(source)
                .sort((a, b) => Number(a) - Number(b))
                .map((key) => {
                const row = source[key];
                return Array.isArray(row) ? [...row] : [];
            });
        };
        const numbers = parseMatrix(candidate.numbers);
        const marked = parseMatrix(candidate.marked);
        if (!candidate.id || !numbers || !marked) {
            return null;
        }
        return {
            id: candidate.id,
            numbers,
            marked
        };
    }
    // Placeholder until we plug in a real validator that checks patterns + host confirmation
    validateBingoClaim(round, claim) {
        if (!round.calls.length) {
            return false;
        }
        // TODO: Implement actual validation logic using call history + claim.pattern metadata.
        return true;
    }
    persist(promise) {
        if (!promise)
            return;
        promise.catch((error) => {
            console.error('[GameService] Firestore error', error);
            if (this.isAuthError(error)) {
                this.disableFirestore();
            }
        });
    }
    async saveGameSnapshot(game) {
        if (!this.gamesCollection || this.firestoreDisabled) {
            return;
        }
        try {
            await this.gamesCollection.doc(game.code).set({
                code: game.code,
                createdAt: game.createdAt,
                mode: game.mode,
                hostSocketId: game.hostSocketId ?? null,
                state: game.state,
                payout: game.payout,
                activeRoundId: game.activeRoundId ?? null,
                updatedAt: Date.now()
            }, { merge: true });
        }
        catch (error) {
            console.warn('[GameService] Unable to save game snapshot:', error);
            if (this.isAuthError(error)) {
                this.disableFirestore();
            }
        }
    }
    async savePlayer(gameCode, player) {
        if (!this.gamesCollection || this.firestoreDisabled) {
            return;
        }
        try {
            await this.gamesCollection
                .doc(gameCode)
                .collection('players')
                .doc(player.id)
                .set({
                id: player.id,
                name: player.name,
                connectedAt: player.connectedAt,
                status: player.status,
                hasSubmittedBingo: player.hasSubmittedBingo,
                card: this.serializeCard(player.card)
            });
        }
        catch (error) {
            console.warn('[GameService] Unable to save player:', error);
            if (this.isAuthError(error)) {
                this.disableFirestore();
            }
        }
    }
    async saveRound(gameCode, round) {
        if (!this.gamesCollection || this.firestoreDisabled) {
            return;
        }
        try {
            await this.gamesCollection
                .doc(gameCode)
                .collection('rounds')
                .doc(round.id)
                .set({
                id: round.id,
                sequence: round.sequence,
                startedAt: round.startedAt,
                endedAt: round.endedAt ?? null,
                status: round.status,
                calls: round.calls,
                winners: round.winners
            }, { merge: true });
        }
        catch (error) {
            console.warn('[GameService] Unable to save round:', error);
            if (this.isAuthError(error)) {
                this.disableFirestore();
            }
        }
    }
    async updateRoundCalls(gameCode, round) {
        if (!this.gamesCollection || this.firestoreDisabled) {
            return;
        }
        try {
            await this.gamesCollection
                .doc(gameCode)
                .collection('rounds')
                .doc(round.id)
                .set({ calls: round.calls, updatedAt: Date.now() }, { merge: true });
        }
        catch (error) {
            console.warn('[GameService] Unable to update round calls:', error);
            if (this.isAuthError(error)) {
                this.disableFirestore();
            }
        }
    }
    isAuthError(error) {
        if (!error)
            return false;
        const code = error.code;
        const message = error.message ?? '';
        return code === 16 || code === 'UNAUTHENTICATED' || message.includes('UNAUTHENTICATED');
    }
    disableFirestore() {
        if (this.firestoreDisabled) {
            return;
        }
        console.warn('[GameService] Disabling Firestore persistence after authentication errors.');
        this.firestoreDisabled = true;
        this.gamesCollection = null;
    }
    getActiveOrPendingGame() {
        return Array.from(this.games.values()).find((game) => game.state !== 'complete');
    }
    async restoreLatestGame() {
        if (this.hasLoadedFromFirestore || !this.gamesCollection || this.firestoreDisabled) {
            this.hasLoadedFromFirestore = true;
            return this.getActiveOrPendingGame() ?? null;
        }
        try {
            const snapshot = await this.gamesCollection.orderBy('createdAt', 'desc').limit(1).get();
            this.hasLoadedFromFirestore = true;
            if (snapshot.empty) {
                return null;
            }
            const gameDoc = snapshot.docs[0];
            const data = gameDoc.data();
            const playersSnap = await gameDoc.ref.collection('players').get();
            const players = new Map();
            playersSnap.forEach((playerDoc) => {
                const playerData = playerDoc.data();
                players.set(playerDoc.id, {
                    id: String(playerData.id ?? playerDoc.id),
                    name: String(playerData.name ?? 'Player'),
                    connectedAt: Number(playerData.connectedAt ?? Date.now()),
                    status: playerData.status ?? 'disconnected',
                    hasSubmittedBingo: Boolean(playerData.hasSubmittedBingo),
                    card: this.deserializeCard(playerData.card) ?? this.generateBingoCard()
                });
            });
            const roundsSnap = await gameDoc.ref.collection('rounds').orderBy('sequence').get();
            const rounds = roundsSnap.docs.map((roundDoc) => {
                const roundData = roundDoc.data();
                return {
                    ...roundData,
                    calls: roundData.calls ?? [],
                    winners: roundData.winners ?? []
                };
            });
            const restoredCode = data.code.toUpperCase();
            const restored = {
                code: restoredCode,
                createdAt: data.createdAt,
                mode: data.mode ?? 'classic',
                state: data.state ?? 'idle',
                payout: data.payout ?? 0,
                hostSocketId: data.hostSocketId ?? undefined,
                players,
                rounds,
                activeRoundId: data.activeRoundId ?? undefined
            };
            this.games.clear();
            this.games.set(restored.code, restored);
            return restored;
        }
        catch (error) {
            this.hasLoadedFromFirestore = true;
            console.warn('[GameService] Falling back to in-memory storage. Firestore restore failed:', error);
            if (this.isAuthError(error)) {
                this.disableFirestore();
            }
            return this.getActiveOrPendingGame() ?? null;
        }
    }
    setPayout(code, amount) {
        const game = this.requireGame(code);
        if (game.state === 'active') {
            throw new Error('Cannot update payout once round has started');
        }
        game.payout = amount;
        this.persist(this.saveGameSnapshot(game));
        return game;
    }
}
export const gameService = new GameService();
