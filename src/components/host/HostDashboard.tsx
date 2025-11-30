import { useState, useEffect, useRef } from 'react';
import gsap from 'gsap';
import { QRCodeSVG } from 'qrcode.react';
import CallBall from '../shared/CallBall';
import ActionButton from '../shared/ActionButton';
import styles from '../../styles/HostDashboard.module.css';
import { Copy, Play, SkipForward, ArrowLeft, CirclePlus, StopCircle, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { createGame, getGameState } from '../../lib/apiClient';
import type { GameStateResponse, BingoCallResponse } from '../../lib/apiClient';
import { useSocket } from '../../context/SocketContext';

interface HostDashboardProps {
  onBack: () => void;
}

interface PlayerInvite {
  name: string;
  link: string;
}

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0
});

const formatCurrency = (value: number) => currencyFormatter.format(Number.isFinite(value) ? value : 0);

export default function HostDashboard({ onBack }: HostDashboardProps) {
  const socket = useSocket();
  const [gameCode, setGameCode] = useState<string | null>(null);
  const [roundStatus, setRoundStatus] = useState<'idle' | 'active' | 'complete'>('idle');
  const [currentCall, setCurrentCall] = useState<{ letter: string; number: number } | null>(null);
  const [callHistory, setCallHistory] = useState<Array<{ letter: string; number: number }>>([]);
  const [winners, setWinners] = useState<Array<{ place: number; name: string }>>([]);
  const [players, setPlayers] = useState<Array<{ id: string; name: string; connected: boolean }>>([]);
  const [isCreatingGame, setIsCreatingGame] = useState(false);
  const [isStartingRound, setIsStartingRound] = useState(false);
  const [isCallingNumber, setIsCallingNumber] = useState(false);
  const [showQR, setShowQR] = useState(false);
  const [autoDrawEnabled, setAutoDrawEnabled] = useState(false);
  const [payout, setPayout] = useState(0);
  const [payoutInput, setPayoutInput] = useState('');
  const [savedPayout, setSavedPayout] = useState(0);
  const lastPayoutRef = useRef<number | null>(null);
  const pendingPayoutRef = useRef<number | null>(null);
  const [inviteName, setInviteName] = useState('');
  const [issuedInvite, setIssuedInvite] = useState<PlayerInvite | null>(null);
  const playersRef = useRef<Array<{ id: string; name: string; connected: boolean }>>([]);

  const callBallRef = useRef<HTMLDivElement>(null);
  const qrModalRef = useRef<HTMLDivElement>(null);

  // Generate join URL for QR code
  const joinUrl = gameCode ? `${window.location.origin}/player?join=${gameCode}` : '';

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  useEffect(() => {
    if (!gameCode) {
      setInviteName('');
      setIssuedInvite(null);
      return;
    }
    setIssuedInvite((prev) =>
      prev
        ? {
            ...prev,
            link: `${window.location.origin}/player?join=${gameCode}&player=${encodeURIComponent(prev.name)}`
          }
        : null
    );
  }, [gameCode]);

  useEffect(() => {
    if (showQR && qrModalRef.current) {
      gsap.fromTo(qrModalRef.current,
        { opacity: 0, scale: 0.8 },
        { opacity: 1, scale: 1, duration: 0.3, ease: 'back.out(1.7)' }
      );
    }
    if (showQR) {
      console.log('[Host] QR modal opened', { joinUrl });
    }
  }, [showQR]);

  useEffect(() => {
    console.log('[Host] Host dashboard mounted', {
      gameCode,
      playersTotal: players.length,
      roundStatus
    });
    return () => {
      console.log('[Host] Host dashboard unmounted');
    };
  }, [gameCode, players.length, roundStatus]);

  useEffect(() => {
    getGameState('ACTIVE')
      .then((state) => {
        if (!state?.code) return;
        hydrateFromState(state);
        socket.emit('host:register', { gameCode: state.code });
      })
      .catch(() => {
        setGameCode(null);
        setPayout(0);
        setPayoutInput('');
        setSavedPayout(0);
        lastPayoutRef.current = 0;
        pendingPayoutRef.current = null;
      });
  }, [socket]);

  useEffect(() => {
    if (!gameCode) return;
    socket.emit('host:register', { gameCode });
    getGameState(gameCode)
      .then(hydrateFromState)
      .catch(() => {
        setCallHistory([]);
        setCurrentCall(null);
        setWinners([]);
        setPayout(0);
        setPayoutInput('');
        setSavedPayout(0);
        lastPayoutRef.current = 0;
        pendingPayoutRef.current = null;
      });
  }, [socket, gameCode]);

  useEffect(() => {
    const handleGameUpdate = (state: GameStateResponse) => {
      if (gameCode && state.code !== gameCode) return;
      if (!gameCode) {
        setGameCode(state.code);
      }

      hydrateFromState(state);
    };

    const handleCall = (call: BingoCallResponse) => {
      setCurrentCall(call);
      setCallHistory((prev) => [call, ...prev]);
    };

    const handleRoundStarted = () => {
      setRoundStatus('active');
      setCurrentCall(null);
      setCallHistory([]);
      setWinners([]);
    };

    const handleRoundEnded = () => {
      setRoundStatus('complete');
      setAutoDrawEnabled(false);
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
    socket.on('round:ended', handleRoundEnded);
    socket.on('bingo:update', handleBingoUpdate);

    return () => {
      socket.off('game:update', handleGameUpdate);
      socket.off('round:call', handleCall);
      socket.off('round:started', handleRoundStarted);
      socket.off('round:ended', handleRoundEnded);
      socket.off('bingo:update', handleBingoUpdate);
    };
  }, [socket, gameCode]);

  const hydrateFromState = (state: GameStateResponse) => {
    setGameCode(state.code);
    const nextPayout = state.payout ?? 0;
    const previousPayout = lastPayoutRef.current;
    const hasUpdated = previousPayout !== null && previousPayout !== nextPayout;
    const isLocalUpdate = pendingPayoutRef.current !== null && pendingPayoutRef.current === nextPayout;

    if (hasUpdated && !isLocalUpdate) {
      toast.info('Payout updated', {
        description: formatCurrency(nextPayout)
      });
    }

    if (isLocalUpdate) {
      pendingPayoutRef.current = null;
    }

    lastPayoutRef.current = nextPayout;
    setSavedPayout(nextPayout);
    setPayout(nextPayout);
    setPayoutInput(String(nextPayout));
    const normalizedPlayers = state.players.map((player) => ({
      id: player.id,
      name: player.name,
      connected: player.status === 'connected'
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
      const winnerList = state.round.winners.map((winner) => ({
        place: winner.placement,
        name: normalizedPlayers.find((player) => player.id === winner.playerId)?.name ?? 'Player'
      }));
      setWinners(winnerList);
    } else {
      setWinners([]);
    }

    setRoundStatus(state.state ?? (state.round?.status === 'active' ? 'active' : state.round?.status === 'complete' ? 'complete' : 'idle'));
  };

  const handleCreateGame = async () => {
    if (gameCode && roundStatus === 'active') {
      toast.info('Game already exists', {
        description: 'Finish the active round before creating a new game.'
      });
      return;
    }
    setIsCreatingGame(true);
    try {
      const { code } = await createGame();
      setGameCode(code);
      socket.emit('host:register', { gameCode: code });
      setRoundStatus('idle');
      setCurrentCall(null);
      setCallHistory([]);
      setWinners([]);
      setPlayers([]);
      setPayout(0);
      setPayoutInput('0');
      setSavedPayout(0);
      lastPayoutRef.current = 0;
      pendingPayoutRef.current = null;
      console.log('[Host] Game created', { code });
      toast.success('Game created', { description: `Share code ${code} with players.` });
    } catch (error) {
      console.error('[Host] Failed to create game', error);
      toast.error('Unable to create game', {
        description: (error as Error).message ?? 'Please try again.'
      });
    } finally {
      setIsCreatingGame(false);
    }
  };

  const handleStartRound = () => {
    if (!gameCode) return;
    if (activePlayers < 2) {
      toast.info('Need at least two connected players before starting.');
      return;
    }
    setIsStartingRound(true);
    socket.emit('round:start', { gameCode });
    console.log('[Host] Classic round start requested');
    setIsStartingRound(false);
  };

  const handleNextCall = () => {
    if (!gameCode || roundStatus !== 'active') return;
    setIsCallingNumber(true);
    socket.emit('round:call-next', { gameCode });
    setIsCallingNumber(false);
  };

  const handleEndRound = () => {
    if (!gameCode || roundStatus !== 'active') return;
    socket.emit('round:end', { gameCode });
    console.log('[Host] Classic round end requested');
  };

  const handlePayoutSave = () => {
    if (!gameCode) return;
    if (Number.isNaN(payout) || payout < 0) {
      toast.error('Enter a valid payout amount');
      return;
    }
    pendingPayoutRef.current = payout;
    socket.emit(
      'game:set-payout',
      { gameCode, payout },
      (response: { ok: boolean; message?: string }) => {
        if (!response?.ok) {
          pendingPayoutRef.current = null;
          toast.error(response?.message ?? 'Unable to update payout');
        } else {
          toast.success('Payout saved', {
            description: formatCurrency(payout)
          });
        }
      }
    );
  };

  const copyGameCode = () => {
    if (!gameCode) return;
    navigator.clipboard.writeText(gameCode);
    console.log('[Host] Game code copied');
  };

  const copyJoinLink = () => {
    if (!joinUrl) return;
    navigator.clipboard.writeText(joinUrl);
    toast.success('Join link copied');
  };

  const handleIssueInvite = () => {
    if (!gameCode) {
      toast.error('Create a game before issuing invites');
      return;
    }
    const normalizedName = inviteName.trim();
    if (!normalizedName) {
      toast.error('Enter a player name');
      return;
    }
    const link = `${window.location.origin}/player?join=${gameCode}&player=${encodeURIComponent(normalizedName)}`;
    setIssuedInvite({ name: normalizedName, link });
    toast.success('Invite ready', {
      description: `Share with ${normalizedName}`
    });
  };

  const copyInviteLink = () => {
    if (!issuedInvite) return;
    navigator.clipboard.writeText(issuedInvite.link);
    toast.success('Invite link copied');
  };

  const copyInviteCode = () => {
    if (!gameCode) return;
    navigator.clipboard.writeText(gameCode);
    toast.success('Join code copied');
  };

  const clearIssuedInvite = () => {
    setIssuedInvite(null);
    setInviteName('');
  };

  const roundStatusCopy: Record<typeof roundStatus, string> = {
    idle: 'Waiting for host to start the classic round',
    active: 'Round in progress',
    complete: 'Round finished'
  };

  const hasGame = Boolean(gameCode);
  const activePlayers = players.filter((player) => player.connected).length;
  const autoDrawActive = autoDrawEnabled && roundStatus === 'active';

  useEffect(() => {
    if (!autoDrawActive || !gameCode) return;
    const interval = setInterval(() => {
      console.log('[Host] Auto draw triggered');
      socket.emit('round:call-next', { gameCode });
    }, 8000);
    return () => clearInterval(interval);
  }, [autoDrawActive, socket, gameCode]);

  useEffect(() => {
    if (currentCall && callBallRef.current) {
      gsap.fromTo(callBallRef.current,
        { scale: 0, rotation: -180 },
        { 
          scale: 1, 
          rotation: 0,
          duration: 0.6,
          ease: 'back.out(1.7)'
        }
      );
    }
  }, [currentCall]);

  return (
    <div className={styles.dashboard}>
      <div className={styles.header}>
        <div className={styles.branding}>
          <button onClick={onBack} className={styles.backButton}>
            <ArrowLeft size={20} />
            Back
          </button>
          <h1 className={styles.logo}>AFTA Bingo Host Panel</h1>
        </div>
        <div className={styles.gameInfo}>
          <div className={styles.gameCodeBox}>
            <span className={styles.codeLabel}>Game Code</span>
            <div className={styles.codeDisplay}>
              <span className={styles.code}>{gameCode ?? '------'}</span>
              <button 
                onClick={copyGameCode} 
                className={styles.copyButton} 
                title={hasGame ? 'Copy Code' : 'Create a game first'}
                disabled={!hasGame}
              >
                <Copy size={18} />
              </button>
              <button 
                onClick={() => hasGame && setShowQR(true)} 
                className={styles.qrButton} 
                title={hasGame ? 'Show QR Code' : 'Create a game first'}
                disabled={!hasGame}
              >
                📱
              </button>
            </div>
          </div>
          <div className={styles.modeBadge}>
            <span className={styles.badge}>Classic Mode</span>
          </div>
          <div className={styles.roundStatusPill}>
            <span className={styles.statusLabel}>Round Status</span>
            <span className={styles.statusValue}>{roundStatusCopy[roundStatus]}</span>
          </div>
        </div>
      </div>

      <div className={styles.mainContent}>
        <div className={styles.leftPanel}>
          <div className={styles.controls}>
            <h2 className={styles.sectionTitle}>Controls</h2>
            <div className={styles.buttonGrid}>
              <ActionButton
                variant="primary"
                icon={<CirclePlus size={20} />}
                onClick={handleCreateGame}
                disabled={isCreatingGame || Boolean(gameCode)}
              >
                Create Game
              </ActionButton>
              <ActionButton
                variant="primary"
                icon={<Play size={20} />}
                onClick={handleStartRound}
                disabled={!gameCode || roundStatus === 'active' || activePlayers < 2 || isStartingRound}
              >
                {roundStatus === 'complete' ? 'Restart Round' : 'Start Round'}
              </ActionButton>
              <ActionButton
                variant="primary"
                icon={<SkipForward size={20} />}
                onClick={handleNextCall}
                disabled={!hasGame || roundStatus !== 'active' || isCallingNumber}
              >
                Next Call
              </ActionButton>
              <ActionButton
                variant="danger"
                icon={<StopCircle size={20} />}
                onClick={handleEndRound}
                disabled={!hasGame || roundStatus !== 'active'}
              >
                End Round
              </ActionButton>
              <ActionButton
                variant="secondary"
                icon={<Zap size={20} />}
                onClick={() => setAutoDrawEnabled((prev) => !prev)}
                active={autoDrawEnabled}
                disabled={roundStatus !== 'active'}
              >
                Auto Draw {autoDrawEnabled ? 'ON' : 'OFF'}
              </ActionButton>
            </div>
            <div className={styles.payoutControl}>
              <label className={styles.payoutLabel}>Payout</label>
              <div className={styles.payoutInputs}>
                <input
                  type="number"
                  min={0}
                  value={payoutInput}
                  onChange={(e) => {
                    setPayoutInput(e.target.value);
                    const numeric = Number(e.target.value);
                    if (!Number.isNaN(numeric)) {
                      setPayout(numeric);
                    }
                  }}
                  disabled={!gameCode || roundStatus === 'active'}
                />
                <button
                  onClick={handlePayoutSave}
                  disabled={!gameCode || roundStatus === 'active' || payoutInput.trim() === ''}
                >
                  Save
                </button>
              </div>
              <div className={styles.payoutMeta}>
                <span className={styles.payoutMetaLabel}>Last saved payout</span>
                <span className={styles.payoutMetaValue}>{formatCurrency(savedPayout)}</span>
              </div>
            </div>
            <p className={styles.startHint}>
              {activePlayers < 2
                ? `Need at least 2 connected players to start (current: ${activePlayers}).`
                : `Ready to start with ${activePlayers} players.`}
            </p>
          </div>

          {hasGame && (
            <div className={styles.joinWidget}>
              <div className={styles.joinWidgetHeader}>
                <span className={styles.joinWidgetLabel}>Active Game</span>
                <button onClick={() => setShowQR(true)} className={styles.joinWidgetAction}>
                  Expand
                </button>
              </div>
              <div className={styles.joinWidgetBody}>
                <div className={styles.joinWidgetQr}>
                  <QRCodeSVG 
                    value={joinUrl}
                    size={120}
                    bgColor="transparent"
                    fgColor="#4ec9ff"
                  />
                </div>
                <div className={styles.joinWidgetInfo}>
                  <p className={styles.joinWidgetHint}>Share this link</p>
                  <p className={styles.joinWidgetLink}>{joinUrl}</p>
                  <button className={styles.joinWidgetCopy} onClick={copyJoinLink}>
                    Copy Join Link
                  </button>
                </div>
              </div>
            </div>
          )}

          {hasGame && (
            <div className={styles.inviteWidget}>
              <div className={styles.inviteWidgetHeader}>
                <div>
                  <p className={styles.inviteWidgetLabel}>Issue Join Code</p>
                  <p className={styles.inviteWidgetSub}>Generate a personalized link for a player</p>
                </div>
                {issuedInvite && (
                  <button className={styles.inviteClearButton} onClick={clearIssuedInvite}>
                    Reset
                  </button>
                )}
              </div>
              <div className={styles.inviteForm}>
                <input
                  type="text"
                  maxLength={20}
                  placeholder="Player name"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                />
                <button onClick={handleIssueInvite} disabled={!inviteName.trim()}>
                  Generate
                </button>
              </div>
              {issuedInvite ? (
                <div className={styles.inviteDetails}>
                  <div className={styles.inviteInfo}>
                    <p className={styles.inviteName}>{issuedInvite.name}</p>
                    <p className={styles.inviteLink}>{issuedInvite.link}</p>
                    <div className={styles.inviteActions}>
                      <button onClick={copyInviteLink}>Copy Link</button>
                      <button onClick={copyInviteCode}>Copy Code</button>
                    </div>
                  </div>
                  <div className={styles.inviteQr}>
                    <QRCodeSVG
                      value={issuedInvite.link}
                      size={120}
                      bgColor="transparent"
                      fgColor="#39FF14"
                    />
                  </div>
                </div>
              ) : (
                <p className={styles.invitePlaceholder}>
                  Enter a name above to create a ready-to-share invite with QR code.
                </p>
              )}
            </div>
          )}

          <div className={styles.roundStatus}>
            <h2 className={styles.sectionTitle}>Round Status</h2>
            <p className={styles.roundSummary}>{roundStatusCopy[roundStatus]}</p>
            {winners.length > 0 ? (
              <div className={styles.winnersList}>
                {winners.map((winner) => (
                  <div key={winner.place} className={styles.winnerItem}>
                    <div className={`${styles.placeBadge} ${styles[`place${winner.place}`]}`}>
                      {winner.place === 1 ? '🥇' : winner.place === 2 ? '🥈' : '🥉'}
                    </div>
                    <span className={styles.winnerName}>{winner.name}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className={styles.emptyState}>
                <p>No winners yet</p>
                <span className={styles.emptyHint}>First player to call bingo ends the round</span>
              </div>
            )}
          </div>

          <div className={styles.playerList}>
            <h2 className={styles.sectionTitle}>Players ({players.length})</h2>
            {players.length > 0 ? (
              <div className={styles.players}>
                {players.map((player) => (
                  <div key={player.id} className={styles.playerItem}>
                    <div className={`${styles.statusDot} ${player.connected ? styles.connected : styles.disconnected}`} />
                    <span className={styles.playerName}>{player.name}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className={styles.emptyState}>
                <p>No players connected</p>
                <span className={styles.emptyHint}>Share the join link to bring players in</span>
              </div>
            )}
          </div>
        </div>

        <div className={styles.rightPanel}>
          <div className={styles.callDisplay}>
            <h2 className={styles.sectionTitle}>Current Call</h2>
            {currentCall ? (
              <div className={styles.currentCallBall} ref={callBallRef}>
                <CallBall letter={currentCall.letter} number={currentCall.number} size="huge" />
              </div>
            ) : (
              <div className={styles.emptyState}>
                <p>No calls yet</p>
                <span className={styles.emptyHint}>
                  {roundStatus === 'active' ? 'Tap Next Call to begin' : 'Start the round to begin calling'}
                </span>
              </div>
            )}
          </div>

          <div className={styles.callHistory}>
            <h2 className={styles.sectionTitle}>Call History</h2>
            {callHistory.length > 0 ? (
              <div className={styles.historyList}>
                {callHistory.map((call, index) => (
                  <div key={index} className={styles.historyItem}>
                    <span className={styles.historyLetter}>{call.letter}</span>
                    <span className={styles.historyNumber}>{call.number}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className={styles.emptyState}>
                <p>No numbers called</p>
                <span className={styles.emptyHint}>Called numbers will appear here in order</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {showQR && hasGame && (
        <div className={styles.qrModal} onClick={() => setShowQR(false)}>
          <div className={styles.qrContent} ref={qrModalRef} onClick={(e) => e.stopPropagation()}>
            <h2 className={styles.qrTitle}>Scan to Join Game</h2>
            <div className={styles.qrCodeWrapper}>
              <QRCodeSVG 
                value={joinUrl}
                size={256}
                level="H"
                bgColor="#ffffff"
                fgColor="#0a0e27"
              />
            </div>
            <p className={styles.qrGameCode}>Game Code: <strong>{gameCode}</strong></p>
            <button onClick={() => setShowQR(false)} className={styles.qrCloseButton}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
