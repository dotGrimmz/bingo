import { useState, useEffect, useRef } from 'react';
import gsap from 'gsap';
import CallBall from '../shared/CallBall';
import styles from '../../styles/TVDisplay.module.css';
import { ArrowLeft } from 'lucide-react';
import { useSocket } from '../../context/SocketContext';
import { getGameState } from '../../lib/apiClient';
import type { BingoCallResponse, GameStateResponse } from '../../lib/apiClient';

interface TVDisplayProps {
  onBack: () => void;
}

export default function TVDisplay({ onBack }: TVDisplayProps) {
  const socket = useSocket();
  const searchParamsCode = new URLSearchParams(window.location.search).get('join')?.toUpperCase() ?? '';
  const [gameCodeInput, setGameCodeInput] = useState(searchParamsCode);
  const [activeGameCode, setActiveGameCode] = useState(searchParamsCode);
  const [currentCall, setCurrentCall] = useState<BingoCallResponse | null>(null);
  const [callHistory, setCallHistory] = useState<BingoCallResponse[]>([]);
  const [winners, setWinners] = useState<Array<{ name: string; place: number }>>([]);
  const [players, setPlayers] = useState<Array<{ id: string; name: string }>>([]);
  const [joinError, setJoinError] = useState('');
  const backgroundRef = useRef<HTMLDivElement>(null);
  const playersRef = useRef<Array<{ id: string; name: string }>>([]);

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  useEffect(() => {
    if (backgroundRef.current) {
      gsap.to(backgroundRef.current, {
        backgroundPosition: '200% 200%',
        duration: 20,
        ease: 'none',
        repeat: -1
      });
    }
  }, []);

  const syncStateFromGame = (state: GameStateResponse) => {
    const normalizedPlayers = state.players.map((player) => ({
      id: player.id,
      name: player.name
    }));
    setPlayers(normalizedPlayers);
    playersRef.current = normalizedPlayers;
    if (state.round?.calls?.length) {
      setCallHistory(state.round.calls);
      setCurrentCall(state.round.calls[0]);
    } else {
      setCallHistory([]);
      setCurrentCall(null);
    }

    if (state.round?.winners?.length) {
      setWinners(
        state.round.winners.map((winner) => ({
          place: winner.placement,
          name: normalizedPlayers.find((player) => player.id === winner.playerId)?.name ?? 'Player'
        }))
      );
    } else {
      setWinners([]);
    }
  };

  useEffect(() => {
    if (!activeGameCode) return;
    socket.emit('display:join', { gameCode: activeGameCode }, (response: { ok: boolean; message?: string }) => {
      if (!response?.ok) {
        setJoinError(response?.message ?? 'Unable to join game.');
        setActiveGameCode('');
      } else {
        setJoinError('');
      }
    });
    getGameState(activeGameCode)
      .then((state) => syncStateFromGame(state))
      .catch(() => {
        setCallHistory([]);
        setCurrentCall(null);
        setWinners([]);
      });
  }, [socket, activeGameCode]);

  useEffect(() => {
    const handleGameUpdate = (state: GameStateResponse) => {
      if (!activeGameCode || state.code !== activeGameCode) return;
      syncStateFromGame(state);
    };

    const handleCall = (call: BingoCallResponse) => {
      setCurrentCall(call);
      setCallHistory((prev) => [call, ...prev]);
    };

    const handleRoundStarted = () => {
      setCallHistory([]);
      setCurrentCall(null);
      setWinners([]);
    };

    const handleBingoUpdate = (payload: { winner?: { playerId: string; placement: 1 | 2 | 3 }; valid: boolean }) => {
      if (!payload.winner) return;
      const playerName = playersRef.current.find((player) => player.id === payload.winner!.playerId)?.name ?? 'Player';
      setWinners((prev) => {
        if (prev.some((winner) => winner.name === playerName)) {
          return prev;
        }
        return [...prev, { place: payload.winner!.placement, name: playerName }];
      });
    };

    socket.on('game:update', handleGameUpdate);
    socket.on('round:call', handleCall);
    socket.on('round:started', handleRoundStarted);
    socket.on('bingo:update', handleBingoUpdate);

    return () => {
      socket.off('game:update', handleGameUpdate);
      socket.off('round:call', handleCall);
      socket.off('round:started', handleRoundStarted);
      socket.off('bingo:update', handleBingoUpdate);
    };
  }, [socket, activeGameCode]);

  const handleConnect = () => {
    if (!gameCodeInput.trim()) {
      setJoinError('Enter a game code to connect.');
      return;
    }
    setActiveGameCode(gameCodeInput.trim().toUpperCase());
  };

  return (
    <div className={styles.tvDisplay}>
      <button onClick={onBack} className={styles.backButton}>
        <ArrowLeft size={24} />
        Exit TV Display
      </button>

      <div ref={backgroundRef} className={styles.animatedBackground}></div>

      {!activeGameCode && (
        <div className={styles.joinOverlay}>
          <div className={styles.joinCard}>
            <h2>Connect to a Game</h2>
            <input
              className={styles.joinInput}
              value={gameCodeInput}
              onChange={(e) => setGameCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter game code"
              maxLength={6}
            />
            {joinError && <p className={styles.joinError}>{joinError}</p>}
            <button className={styles.joinButton} onClick={handleConnect}>
              Watch Game
            </button>
          </div>
        </div>
      )}

      {activeGameCode && (
        <>
          <div className={styles.mainCall}>
            <div className={styles.callBallContainer}>
              {currentCall ? (
                <CallBall letter={currentCall.letter} number={currentCall.number} size="huge" />
              ) : (
                <div className={styles.emptyMessage}>
                  <p>Waiting for the host to start calling numbers…</p>
                </div>
              )}
            </div>
          </div>

          <div className={styles.callHistoryBar}>
            <div className={styles.historyLabel}>Recent Calls</div>
            {callHistory.length > 0 ? (
              <div className={styles.historyScroll}>
                {callHistory.map((call, index) => (
                  <div key={index} className={styles.historyCall}>
                    <span className={styles.historyLetter}>{call.letter}</span>
                    <span className={styles.historyNumber}>{call.number}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className={styles.emptyHistory}>No calls yet</p>
            )}
          </div>

          {winners.length > 0 && (
            <div className={styles.winnerAnnouncement}>
              <div className={styles.winnerBanner}>
                <div className={styles.winnerContent}>
                  <div className={styles.winnerPlace}>
                    {winners[0].place === 1 ? '🥇' : winners[0].place === 2 ? '🥈' : '🥉'}
                  </div>
                  <div className={styles.winnerInfo}>
                    <span className={styles.winnerLabel}>
                      {winners[0].place === 1 ? '1ST' : winners[0].place === 2 ? '2ND' : '3RD'} BINGO!
                    </span>
                    <span className={styles.winnerName}>{winners[0].name}</span>
                  </div>
                </div>
                <div className={styles.winnerGlow}></div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
