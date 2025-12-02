import { useState, useEffect, useRef } from 'react';
import gsap from 'gsap';
import BingoCard from '../shared/BingoCard';
import CallBall from '../shared/CallBall';
import Confetti from '../shared/Confetti';
import styles from '../../styles/PlayerGameScreen.module.css';
import { ChevronUp, ChevronDown, ArrowLeft, Gem } from 'lucide-react';
import { useSocket } from '../../context/SocketContext';
import { getGameState } from '../../lib/apiClient';
import type { BingoCallResponse, GameStateResponse } from '../../lib/apiClient';
import type { ClassicGameSummary, PlayerCardPayload } from '../../types/game';

interface PlayerGameScreenProps {
  playerName: string;
  gameCode: string;
  playerId: string | null;
  card: PlayerCardPayload | null;
  onRoundEnd: (summary: ClassicGameSummary) => void;
  onBack: () => void;
}

// Generate random bingo card
const generateBingoCard = (): (number | 'FREE')[][] => {
  const card: (number | 'FREE')[][] = [];
  const ranges = [
    [1, 15],   // B
    [16, 30],  // I
    [31, 45],  // N
    [46, 60],  // G
    [61, 75]   // O
  ];

  for (let col = 0; col < 5; col++) {
    const [min, max] = ranges[col];
    const numbers: number[] = [];
    while (numbers.length < 5) {
      const num = Math.floor(Math.random() * (max - min + 1)) + min;
      if (!numbers.includes(num)) {
        numbers.push(num);
      }
    }
    for (let row = 0; row < 5; row++) {
      if (!card[row]) card[row] = [];
      card[row][col] = row === 2 && col === 2 ? 'FREE' : numbers[row];
    }
  }
  return card;
};

const createDefaultMarkedTiles = () =>
  Array(5)
    .fill(null)
    .map((_, row) =>
      Array(5)
        .fill(null)
        .map((_, col) => row === 2 && col === 2)
    );

export default function PlayerGameScreen({ playerName, gameCode, playerId, card, onRoundEnd, onBack }: PlayerGameScreenProps) {
  const [bingoNumbers, setBingoNumbers] = useState<(number | 'FREE')[][]>(() => card?.numbers ?? generateBingoCard());
  const [markedTiles, setMarkedTiles] = useState<boolean[][]>(() =>
    card?.marked ? card.marked.map((row) => [...row]) : createDefaultMarkedTiles()
  );
  const [currentCall, setCurrentCall] = useState<BingoCallResponse | null>(null);
  const [callHistory, setCallHistory] = useState<BingoCallResponse[]>([]);
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const [showBingo, setShowBingo] = useState(false);
  const [placement, setPlacement] = useState<1 | 2 | 3 | null>(null);
  const [hasWon, setHasWon] = useState(false);
  const [calledNumbers, setCalledNumbers] = useState<Set<number>>(new Set());
  const [payoutAmount, setPayoutAmount] = useState(0);
  const [playerDirectory, setPlayerDirectory] = useState<Record<string, string>>({});
  const socket = useSocket();

  const historyPanelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (card) {
      setBingoNumbers(card.numbers);
      setMarkedTiles(card.marked.map((row) => [...row]));
    }
  }, [card]);

  useEffect(() => {
    if (historyPanelRef.current) {
      if (historyExpanded) {
        gsap.to(historyPanelRef.current, {
          height: 'auto',
          duration: 0.4,
          ease: 'power2.out'
        });
      } else {
        gsap.to(historyPanelRef.current, {
          height: 0,
          duration: 0.4,
          ease: 'power2.in'
        });
      }
    }
  }, [historyExpanded]);

  const handleTileClick = (row: number, col: number) => {
    const value = bingoNumbers[row][col];
    if (value !== 'FREE' && !calledNumbers.has(value as number)) return;
    if (row === 2 && col === 2) return; // Free space
    const newMarked = markedTiles.map(r => [...r]);
    newMarked[row][col] = !newMarked[row][col];
    setMarkedTiles(newMarked);
  };

  useEffect(() => {
    if (!gameCode) return;
    getGameState(gameCode)
      .then((state) => {
        hydrateFromState(state);
      })
      .catch(() => {
        setCallHistory([]);
        setCurrentCall(null);
      });
  }, [gameCode]);

  useEffect(() => {
    const handleGameUpdate = (state: GameStateResponse) => {
      if (state.code !== gameCode) return;
      hydrateFromState(state);
    };

    const handleCall = (call: BingoCallResponse) => {
      setCurrentCall(call);
      setCallHistory((prev) => {
        const next = [call, ...prev];
        setCalledNumbers(new Set(next.map((c) => c.number)));
        return next;
      });
    };

    const handleRoundStarted = () => {
      setCallHistory([]);
      setCurrentCall(null);
      setHasWon(false);
      setPlacement(null);
      setShowBingo(false);
      setCalledNumbers(new Set());
      setMarkedTiles(card?.marked ? card.marked.map((row) => [...row]) : createDefaultMarkedTiles());
    };

    const handleRoundEnded = (roundData?: GameStateResponse['round']) => {
      setShowBingo(false);
      const winningEntry = roundData?.winners?.[0];
      const playerWon = Boolean(winningEntry && winningEntry.playerId === playerId);
      setPlacement(winningEntry?.placement ?? null);
      setHasWon(playerWon);
      onRoundEnd({
        payout: payoutAmount,
        playerWon,
        winnerName: winningEntry ? playerDirectory[winningEntry.playerId] ?? 'Player' : undefined
      });
    };

    const handleBingoUpdate = (payload: { winner?: { playerId: string; placement: 1 | 2 | 3 }; valid: boolean }) => {
      if (payload.winner && payload.winner.playerId === playerId) {
        if (!hasWon) {
          setPlacement(payload.winner.placement);
          setShowBingo(true);
          setHasWon(true);
        }
      }
    };

    socket.on('game:update', handleGameUpdate);
    socket.on('round:call', handleCall);
    socket.on('round:started', handleRoundStarted);
    socket.on('round:ended', handleRoundEnded);
    socket.on('bingo:update', handleBingoUpdate);

    return () => {
      socket.off('game:update', handleGameUpdate);
      socket.off('round:call', handleCall);
      socket.off('round:started', handleRoundStarted);
      socket.off('round:ended', handleRoundEnded);
      socket.off('bingo:update', handleBingoUpdate);
    };
  }, [socket, gameCode, playerId, onRoundEnd, hasWon, card, playerDirectory, payoutAmount]);

  const handleBingo = () => {
    if (hasWon || !playerId) {
      return;
    }

    socket.emit('bingo:submit', { 
      gameCode, 
      claim: { playerId, pattern: 'classic', markedTiles } 
    }, (response: { ok: boolean; message?: string }) => {
      if (!response?.ok) {
        console.warn('[Player] Bingo submission rejected', response?.message);
        return;
      }
      setHasWon(true);
    });
  };

  const hydrateFromState = (state: GameStateResponse) => {
    setPayoutAmount(state.payout ?? 0);
    const directory: Record<string, string> = {};
    state.players?.forEach((player) => {
      directory[player.id] = player.name;
    });
    setPlayerDirectory(directory);
    if (state.round?.calls?.length) {
      setCallHistory(state.round.calls);
      setCurrentCall(state.round.calls[0]);
      setCalledNumbers(new Set(state.round.calls.map((call) => call.number)));
    } else {
      setCallHistory([]);
      setCurrentCall(null);
      setCalledNumbers(new Set());
    }

  };

  return (
    <div className={styles.gameScreen}>
      {showBingo && <Confetti placement={placement!} />}

      <div className={styles.header}>
        <button onClick={onBack} className={styles.backButton}>
          <ArrowLeft size={20} />
        </button>
        <div className={styles.gameInfo}>
          <h1 className={styles.gameTitle}>AFTA Bingo</h1>
          <p className={styles.gameCode}>Game: {gameCode}</p>
          <p className={styles.playerNameLabel}>Player: {playerName}</p>
        </div>
        <div className={styles.payout}>
          <Gem size={20} />
          <span>{payoutAmount} Diamonds</span>
        </div>
      </div>

      <div className={styles.cardSection}>
        <BingoCard
          numbers={bingoNumbers}
          markedTiles={markedTiles}
          onTileClick={handleTileClick}
          highlightedNumbers={calledNumbers}
        />
      </div>

      <div className={styles.callSection}>
        <div className={styles.latestCall}>
          <p className={styles.callLabel}>Latest Call</p>
          {currentCall ? (
            <CallBall letter={currentCall.letter} number={currentCall.number} size="large" />
          ) : (
            <div className={styles.emptyCall}>
              <p>No calls yet</p>
              <span className={styles.emptyHint}>Waiting for host to start the game</span>
            </div>
          )}
        </div>

        <button 
          className={styles.historyToggle}
          onClick={() => setHistoryExpanded(!historyExpanded)}
        >
          <span>Call History</span>
          {historyExpanded ? <ChevronDown size={20} /> : <ChevronUp size={20} />}
        </button>

        <div ref={historyPanelRef} className={styles.historyPanel}>
          {callHistory.length > 0 ? (
            <div className={styles.historyGrid}>
              {callHistory.map((call, index) => (
                <div key={index} className={styles.historyItem}>
                  <CallBall letter={call.letter} number={call.number} size="small" animate={false} />
                </div>
              ))}
            </div>
          ) : (
            <div className={styles.emptyHistory}>
              <p>No call history</p>
              <span className={styles.emptyHint}>Numbers will appear here once the host starts calling</span>
            </div>
          )}
        </div>
      </div>

      <div className={styles.actions}>
        <button className={styles.bingoButton} onClick={handleBingo} disabled={hasWon || !playerId}>
          <span className={styles.buttonGlow}></span>
          <span className={styles.buttonText}>
            {hasWon ? 'Waiting for host…' : 'BINGO!'}
          </span>
        </button>
      </div>
    </div>
  );
}
