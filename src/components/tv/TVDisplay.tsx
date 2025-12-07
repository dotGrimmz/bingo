import { useState, useEffect, useRef } from 'react';
import gsap from 'gsap';
import CallBall from '../shared/CallBall';
import styles from '../../styles/TVDisplay.module.css';
import { ArrowLeft, AlertTriangle, Gem } from 'lucide-react';
import { useSocket } from '../../context/SocketContext';
import { getGameState } from '../../lib/apiClient';
import type { BingoCallResponse, GameStateResponse } from '../../lib/apiClient';

interface TVDisplayProps {
  onBack: () => void;
}

const AUTH_STORAGE_KEY = 'bingo:tvDisplayAuth';
const READINESS_CIRCUMFERENCE = 2 * Math.PI * 28;
type DisplayPlayer = GameStateResponse['players'][number];

export default function TVDisplay({ onBack }: TVDisplayProps) {
  const socket = useSocket();
  const adminPassword = import.meta.env.VITE_TV_ADMIN_PASSWORD ?? '';
  const requiresPassword = Boolean(adminPassword);
  const [activeGameCode, setActiveGameCode] = useState('');
  const [isAuthorized, setIsAuthorized] = useState(!requiresPassword);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [currentCall, setCurrentCall] = useState<BingoCallResponse | null>(null);
  const [callHistory, setCallHistory] = useState<BingoCallResponse[]>([]);
  const [winners, setWinners] = useState<Array<{ id: string; name: string; place: number }>>([]);
  const [lastRoundWinners, setLastRoundWinners] = useState<Array<{ id: string; name: string; place: number }>>([]);
  const [overlayDismissed, setOverlayDismissed] = useState(false);
  const [players, setPlayers] = useState<DisplayPlayer[]>([]);
  const [loadError, setLoadError] = useState('');
  const [isLoadingGame, setIsLoadingGame] = useState(true);
  const [shouldPollLiveGame, setShouldPollLiveGame] = useState(true);
  const [gameState, setGameState] = useState<GameStateResponse['state']>('idle');
  const [roundStatus, setRoundStatus] = useState<'idle' | 'pending' | 'active' | 'complete'>('idle');
  const [payout, setPayout] = useState(0);
  const [falseBingoAlert, setFalseBingoAlert] = useState<{ timestamp: number } | null>(null);
  const backgroundRef = useRef<HTMLDivElement>(null);
  const backgroundAnimation = useRef<gsap.core.Tween | null>(null);
  const playersRef = useRef<DisplayPlayer[]>([]);

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  useEffect(() => {
    if (backgroundRef.current) {
      backgroundAnimation.current = gsap.to(backgroundRef.current, {
        backgroundPosition: '200% 200%',
        duration: 20,
        ease: 'none',
        repeat: -1
      });
    }
    return () => {
      backgroundAnimation.current?.kill();
      backgroundAnimation.current = null;
    };
  }, []);

  useEffect(() => {
    if (!requiresPassword) {
      setIsAuthorized(true);
      return;
    }
    if (typeof window === 'undefined') {
      return;
    }
    const stored = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (stored && stored === adminPassword) {
      setIsAuthorized(true);
    }
  }, [requiresPassword, adminPassword]);

  const connectedPlayers = players.filter((player) => player.status === 'connected');
  const winnerIds = new Set(winners.map((winner) => winner.id));
  const showPostRoundOverlay =
    isAuthorized && Boolean(activeGameCode) && (gameState === 'complete' || roundStatus === 'complete');
  const showPreGameBanner =
    isAuthorized &&
    Boolean(activeGameCode) &&
    !showPostRoundOverlay &&
    (gameState === 'idle' || roundStatus === 'idle' || roundStatus === 'pending');
  const statusLabel = (() => {
    if (!activeGameCode) return 'Not connected';
    if (roundStatus === 'active' || gameState === 'active') return 'Live now';
    if (showPostRoundOverlay) return 'Round complete';
    if (roundStatus === 'pending') return 'Starting soon';
    return 'Lobby';
  })();
  const stateBadgeClass = `${styles.stateBadge} ${
    statusLabel === 'Live now'
      ? styles.stateLive
      : showPostRoundOverlay
      ? styles.stateComplete
      : styles.stateIdle
  }`;
  const topWinner = lastRoundWinners.find((winner) => winner.place === 1) ?? lastRoundWinners[0];
  const runnerUps = topWinner ? lastRoundWinners.filter((winner) => winner.id !== topWinner.id) : [];
  const shouldShowOverlay = showPostRoundOverlay && !overlayDismissed;
  const showWinnerCelebration = Boolean(topWinner) && shouldShowOverlay;

  useEffect(() => {
    if (!backgroundAnimation.current) {
      return;
    }
    if (shouldShowOverlay) {
      backgroundAnimation.current.pause();
    } else {
      backgroundAnimation.current.resume();
    }
  }, [shouldShowOverlay]);

  useEffect(() => {
    if (!falseBingoAlert) {
      return;
    }
    const timeout = setTimeout(() => setFalseBingoAlert(null), 4000);
    return () => clearTimeout(timeout);
  }, [falseBingoAlert]);

  useEffect(() => {
    if (activeGameCode) {
      return;
    }
    setPlayers([]);
    setCurrentCall(null);
    setCallHistory([]);
    setWinners([]);
    setLastRoundWinners([]);
    setPayout(0);
    setGameState('idle');
    setRoundStatus('idle');
    if (isAuthorized) {
      setShouldPollLiveGame(true);
      setIsLoadingGame(true);
    }
  }, [activeGameCode, isAuthorized]);

  const syncStateFromGame = (state: GameStateResponse) => {
    const normalizedPlayers: DisplayPlayer[] = state.players.map((player) => ({
      ...player,
      readiness: player.readiness ?? { bestLineCompletion: 0, hotLines: 0, completedLines: 0 },
      totalWins: player.totalWins ?? 0
    }));
    setPlayers(normalizedPlayers);
    playersRef.current = normalizedPlayers;
    setGameState(state.state);
    setRoundStatus(state.round?.status ?? (state.state === 'complete' ? 'complete' : 'idle'));
    setPayout(state.payout ?? 0);

    if (state.round?.calls?.length) {
      setCallHistory(state.round.calls);
      setCurrentCall(state.round.calls[0]);
    } else {
      setCallHistory([]);
      setCurrentCall(null);
    }

    if (state.round?.winners?.length) {
      const sorted = [...state.round.winners]
        .sort((a, b) => a.placement - b.placement)
        .map((winner) => ({
          id: winner.playerId,
          place: winner.placement,
          name: normalizedPlayers.find((player) => player.id === winner.playerId)?.name ?? 'Player'
        }));
      setWinners(sorted);
      setLastRoundWinners(sorted);
      setOverlayDismissed(false);
    } else if (state.state !== 'complete') {
      setWinners([]);
      setLastRoundWinners([]);
      setOverlayDismissed(false);
    }
  };

  useEffect(() => {
    if (!isAuthorized || !activeGameCode) return;
    socket.emit('display:join', { gameCode: activeGameCode }, (response: { ok: boolean; message?: string }) => {
      if (!response?.ok) {
        setLoadError(response?.message ?? 'Unable to join game.');
        setActiveGameCode('');
        setIsLoadingGame(false);
        setShouldPollLiveGame(true);
      } else {
        setLoadError('');
      }
    });
    getGameState(activeGameCode)
      .then((state) => syncStateFromGame(state))
      .catch(() => {
        setCallHistory([]);
        setCurrentCall(null);
        setWinners([]);
        setLastRoundWinners([]);
        setPlayers([]);
      });
  }, [socket, activeGameCode, isAuthorized]);

  useEffect(() => {
    if (!isAuthorized || !activeGameCode) return;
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
      setLastRoundWinners([]);
      setOverlayDismissed(false);
      setFalseBingoAlert(null);
      setRoundStatus('active');
      setGameState('active');
    };

    const handleBingoUpdate = (payload: { winner?: { playerId: string; placement: 1 | 2 | 3 }; valid: boolean }) => {
      if (!payload.valid) {
        setFalseBingoAlert({ timestamp: Date.now() });
        return;
      }
      if (!payload.winner) return;
      const playerName = playersRef.current.find((player) => player.id === payload.winner!.playerId)?.name ?? 'Player';
      setWinners((prev) => {
        if (prev.some((winner) => winner.id === payload.winner!.playerId)) {
          return prev;
        }
        return [...prev, { place: payload.winner!.placement, name: playerName, id: payload.winner!.playerId }].sort(
          (a, b) => a.place - b.place
        );
      });
    };

    socket.on('game:update', handleGameUpdate);
    socket.on('round:call', handleCall);
    const handleRoundEnded = (roundData?: GameStateResponse['round']) => {
      setGameState('complete');
      setRoundStatus('complete');
      if (!roundData?.winners?.length) {
        return;
      }
      const mapped = [...roundData.winners]
        .sort((a, b) => a.placement - b.placement)
        .map((winner) => ({
          id: winner.playerId,
          place: winner.placement,
          name: playersRef.current.find((player) => player.id === winner.playerId)?.name ?? 'Player'
        }));
      setWinners(mapped);
      setLastRoundWinners(mapped);
      setOverlayDismissed(false);
    };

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
  }, [socket, activeGameCode, isAuthorized]);

  const handleAuthorize = (event: React.FormEvent) => {
    event.preventDefault();
    if (!requiresPassword) {
      setIsAuthorized(true);
      return;
    }
    if (!passwordInput.trim()) {
      setPasswordError('Password is required.');
      return;
    }
    if (passwordInput.trim() === adminPassword) {
      setIsAuthorized(true);
      setPasswordError('');
      setPasswordInput('');
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(AUTH_STORAGE_KEY, adminPassword);
      }
    } else {
      setPasswordError('Incorrect password. Try again.');
    }
  };

  useEffect(() => {
    if (!showPostRoundOverlay) {
      setOverlayDismissed(false);
    }
  }, [showPostRoundOverlay]);

  useEffect(() => {
    if (!isAuthorized || activeGameCode || !shouldPollLiveGame) {
      return;
    }
    setIsLoadingGame(true);
    setShouldPollLiveGame(false);
    getGameState()
      .then((state) => {
        setIsLoadingGame(false);
        setLoadError('');
        setActiveGameCode(state.code);
        syncStateFromGame(state);
      })
      .catch(() => {
        setIsLoadingGame(false);
        setLoadError('No live game found. Waiting for host to start one.');
        setTimeout(() => setShouldPollLiveGame(true), 5000);
      });
  }, [isAuthorized, activeGameCode, shouldPollLiveGame]);

  return (
    <div className={styles.tvDisplay}>
      <div ref={backgroundRef} className={styles.animatedBackground}></div>

      <div className={styles.topBar}>
        <button onClick={onBack} className={styles.backButton}>
          <ArrowLeft size={20} />
          Exit
        </button>
        <div className={styles.gameMeta}>
          <span className={styles.gameMetaLabel}>{activeGameCode ? `Game ${activeGameCode}` : 'TV Display'}</span>
          <span className={stateBadgeClass}>{statusLabel}</span>
        </div>
        <div className={styles.payoutBadge}>
          <Gem size={18} />
          <span>{activeGameCode ? `${payout} Diamonds` : 'Awaiting game'}</span>
        </div>
      </div>

      {!isAuthorized && (
        <div className={styles.authOverlay}>
          <div className={styles.authCard}>
            <h2>TV Display Locked</h2>
            <p>Enter the admin password to view live game data.</p>
            <form onSubmit={handleAuthorize} className={styles.authForm}>
              <input
                type="password"
                className={styles.authInput}
                value={passwordInput}
                onChange={(event) => setPasswordInput(event.target.value)}
                placeholder="Admin password"
              />
              {passwordError && <p className={styles.authError}>{passwordError}</p>}
              <button type="submit" className={styles.authButton}>
                Unlock Display
              </button>
            </form>
          </div>
        </div>
      )}

      {isAuthorized && !activeGameCode && (
        <div className={styles.joinOverlay}>
          <div className={styles.joinCard}>
            <h2>{isLoadingGame ? 'Fetching live game…' : 'No Live Game'}</h2>
            <p className={styles.joinSubtitle}>
              {isLoadingGame ? 'Checking the bingo servers for an active room.' : loadError || 'Ask the host to create a game.'}
            </p>
          </div>
        </div>
      )}

      {isAuthorized && activeGameCode && (
        <>
          <div className={styles.layout}>
            <aside className={styles.sidebar}>
              <div className={styles.rosterPanel}>
                <div className={styles.rosterHeader}>
                  <div>
                    <p className={styles.rosterTitle}>Players</p>
                    <span className={styles.rosterCounts}>
                      {connectedPlayers.length}/{players.length} joined
                    </span>
                  </div>
                </div>
                {players.length ? (
                  <div className={styles.rosterList}>
                    {players.map((player) => {
                      const readinessScore = Math.max(0, Math.min(1, player.readiness?.bestLineCompletion ?? 0));
                      const readinessPercent = Math.round(readinessScore * 100);
                      const dashOffset = READINESS_CIRCUMFERENCE - (readinessPercent / 100) * READINESS_CIRCUMFERENCE;
                      const rosterClasses = [
                        styles.rosterItem,
                        player.status !== 'connected' ? styles.invited : '',
                        player.readiness?.hotLines ? styles.hot : '',
                        winnerIds.has(player.id) ? styles.rosterWinner : ''
                      ]
                        .filter(Boolean)
                        .join(' ');
                      return (
                        <div key={player.id} className={rosterClasses}>
                          <div className={styles.readinessMeter}>
                            <svg viewBox="0 0 64 64">
                              <circle className={styles.readinessTrack} cx="32" cy="32" r="28" />
                              <circle
                                className={styles.readinessProgress}
                                cx="32"
                                cy="32"
                                r="28"
                                style={{ strokeDasharray: READINESS_CIRCUMFERENCE, strokeDashoffset: dashOffset }}
                              />
                            </svg>
                            <span className={styles.readinessValue}>{readinessPercent}%</span>
                          </div>
                          <div className={styles.playerDetails}>
                            <p className={styles.playerName}>{player.name}</p>
                            <div className={styles.playerMeta}>
                              <span className={styles.statusBadge}>
                                {player.status === 'connected' ? 'Joined' : 'Invited'}
                              </span>
                              <span className={styles.winsBadge}>{player.totalWins} wins</span>
                              {player.readiness?.hotLines > 0 && (
                                <span className={styles.hotlineBadge}>{player.readiness.hotLines}x hot</span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className={styles.emptyRoster}>Waiting for players to join…</p>
                )}
              </div>
            </aside>

            <main className={styles.mainArea}>
              {falseBingoAlert && (
                <div className={styles.falseBingoAlert}>
                  <AlertTriangle size={28} />
                  <div>
                    <p>False Bingo Call</p>
                    <span>Host is double-checking the cards.</span>
                  </div>
                </div>
              )}

              {showPreGameBanner && (
                <div className={styles.lobbyBanner}>
                  <div>
                    <p className={styles.overlayLabel}>Pre-game Lobby</p>
                    <p className={styles.overlayDescription}>
                      {connectedPlayers.length > 0
                        ? `${connectedPlayers.length} player${connectedPlayers.length === 1 ? '' : 's'} ready to play`
                        : 'Waiting for players to join'}
                    </p>
                  </div>
                  <span className={styles.overlayHint}>Host is setting up the next round…</span>
                </div>
              )}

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
                  {winners.slice(0, 3).map((winner) => (
                    <div className={styles.winnerBanner} key={winner.id}>
                      <div className={styles.winnerContent}>
                        <div className={styles.winnerPlace}>
                          {winner.place === 1 ? '🥇' : winner.place === 2 ? '🥈' : '🥉'}
                        </div>
                        <div className={styles.winnerInfo}>
                          <span className={styles.winnerLabel}>
                            {winner.place === 1 ? '1ST' : winner.place === 2 ? '2ND' : '3RD'} BINGO!
                          </span>
                          <span className={styles.winnerName}>{winner.name}</span>
                        </div>
                      </div>
                      <div className={styles.winnerGlow}></div>
                    </div>
                  ))}
                </div>
              )}
            </main>
          </div>

          {shouldShowOverlay && (
            <div className={`${styles.postRoundOverlay} ${showWinnerCelebration ? styles.withCelebration : ''}`}>
              <div className={styles.overlayContent}>
                <p className={styles.overlayLabel}>
                  {showWinnerCelebration ? 'Winner Announced' : 'Round Complete'}
                </p>
                <p className={styles.overlayDescription}>
                  {showWinnerCelebration && topWinner
                    ? `${topWinner.name} takes the crown!`
                    : 'New cards drop once the host starts another round.'}
                </p>

                {showWinnerCelebration && topWinner && (
                  <div className={styles.roundWinnerHighlight}>
                    <div className={styles.roundWinnerBadge}>🥇 1st Place</div>
                    <p className={styles.roundWinnerName}>{topWinner.name}</p>
                    <p className={styles.roundWinnerPayout}>
                      {payout > 0 ? `${payout} Diamonds` : 'Bragging rights unlocked'}
                    </p>
                  </div>
                )}

                {showWinnerCelebration && runnerUps.length > 0 && (
                  <div className={styles.runnerUps}>
                    {runnerUps.map((winner) => (
                      <div key={winner.id} className={styles.runnerUpCard}>
                        <span className={styles.runnerUpPlace}>
                          {winner.place === 2 ? '🥈' : winner.place === 3 ? '🥉' : `#${winner.place}`}
                        </span>
                        <span className={styles.runnerUpName}>{winner.name}</span>
                      </div>
                    ))}
                  </div>
                )}

                {showWinnerCelebration && runnerUps.length > 0 && (
                  <div className={styles.runnerUps}>
                    {runnerUps.map((winner) => (
                      <div key={winner.id} className={styles.runnerUpCard}>
                        <span className={styles.runnerUpPlace}>
                          {winner.place === 2 ? '🥈' : winner.place === 3 ? '🥉' : `#${winner.place}`}
                        </span>
                        <span className={styles.runnerUpName}>{winner.name}</span>
                      </div>
                    ))}
                  </div>
                )}

                {showWinnerCelebration && lastRoundWinners.length > 0 && (
                  <div className={styles.roundSummaryList}>
                    {lastRoundWinners.map((winner) => (
                      <div key={winner.id} className={styles.roundSummaryRow}>
                        <span className={styles.roundSummaryPlace}>
                          {winner.place === 1 ? '🥇' : winner.place === 2 ? '🥈' : winner.place === 3 ? '🥉' : `#${winner.place}`}
                        </span>
                        <span className={styles.roundSummaryName}>{winner.name}</span>
                      </div>
                    ))}
                  </div>
                )}

                <span className={styles.overlayHint}>
                  {showWinnerCelebration
                    ? 'Congratulate the winners while the host lines up the next game.'
                    : 'Let the host know you are ready for the next game!'}
                </span>

                {showWinnerCelebration && (
                  <div className={styles.overlayFireworks}>
                    {Array.from({ length: 6 }).map((_, index) => (
                      <span key={index} style={{ animationDelay: `${index * 0.15}s` }}></span>
                    ))}
                  </div>
                )}
                <button className={styles.closeOverlayButton} onClick={() => setOverlayDismissed(true)}>
                  Close
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
