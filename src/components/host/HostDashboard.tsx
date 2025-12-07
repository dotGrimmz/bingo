import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import gsap from 'gsap';
import { QRCodeSVG } from 'qrcode.react';
import CallBall from '../shared/CallBall';
import ActionButton from '../shared/ActionButton';
import styles from '../../styles/HostDashboard.module.css';
import { Copy, Play, SkipForward, ArrowLeft, CirclePlus, StopCircle, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { createGame, getGameState, getRegistryPlayers, createRegistryPlayer } from '../../lib/apiClient';
import type { GameStateResponse, BingoCallResponse, PlayerRegistryProfile } from '../../lib/apiClient';
import { useSocket } from '../../context/SocketContext';

interface HostDashboardProps {
  onBack: () => void;
}

interface PlayerInvite {
  id: string;
  name: string;
  link: string;
}

type DisplayPlayer = {
  id: string;
  name: string;
  connected: boolean;
  pending?: boolean;
  pendingLink?: string;
  key?: string;
};

interface PendingPlayer {
  id: string;
  name: string;
  link: string;
  key: string;
}

const currencyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0
});

const formatCurrency = (value: number) => currencyFormatter.format(Number.isFinite(value) ? value : 0);
const getPendingStorageKey = (gameCode: string) => `host-pending-players:${gameCode}`;
const normalizeName = (value: string) => value.trim().toLowerCase();
const generateInviteId = () => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `invite-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
};
const RECENT_WINNERS_PAGE_SIZE = 5;
const formatRelativeTime = (timestamp?: number) => {
  if (!timestamp) {
    return '—';
  }
  const diff = Date.now() - timestamp;
  if (diff < 60000) {
    return 'Just now';
  }
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) {
    return `${minutes}m ago`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  if (days < 7) {
    return `${days}d ago`;
  }
  return new Date(timestamp).toLocaleDateString();
};

export default function HostDashboard({ onBack }: HostDashboardProps) {
  const socket = useSocket();
  const [gameCode, setGameCode] = useState<string | null>(null);
  const [roundStatus, setRoundStatus] = useState<'idle' | 'active' | 'complete'>('idle');
  const [currentCall, setCurrentCall] = useState<{ letter: string; number: number } | null>(null);
  const [callHistory, setCallHistory] = useState<Array<{ letter: string; number: number }>>([]);
  const [winners, setWinners] = useState<Array<{ place: number; name: string }>>([]);
  const [players, setPlayers] = useState<DisplayPlayer[]>([]);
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
  const [pendingPlayers, setPendingPlayers] = useState<PendingPlayer[]>([]);
  const playersRef = useRef<DisplayPlayer[]>([]);
  const [registryPlayers, setRegistryPlayers] = useState<PlayerRegistryProfile[]>([]);
  const [isLoadingRegistry, setIsLoadingRegistry] = useState(false);
  const [newRegistryName, setNewRegistryName] = useState('');
  const [recentWinnersPage, setRecentWinnersPage] = useState(0);

  const callBallRef = useRef<HTMLDivElement>(null);
  const qrModalRef = useRef<HTMLDivElement>(null);

  // Generate join URL for QR code
  const joinUrl = gameCode ? `${window.location.origin}/player?join=${gameCode}` : '';

  useEffect(() => {
    playersRef.current = players;
  }, [players]);

  const loadRegistryPlayers = useCallback(() => {
    setIsLoadingRegistry(true);
    getRegistryPlayers()
      .then((players) => {
        setRegistryPlayers(players);
      })
      .catch((error) => {
        console.warn('[Host] Failed to load registry players', error);
        toast.error('Unable to load saved players');
      })
      .finally(() => setIsLoadingRegistry(false));
  }, []);

  useEffect(() => {
    loadRegistryPlayers();
  }, [loadRegistryPlayers]);

  useEffect(() => {
    setRecentWinnersPage(0);
  }, [registryPlayers]);

  useEffect(() => {
    if (!gameCode) {
      setInviteName('');
      setIssuedInvite(null);
      setPendingPlayers([]);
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
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(getPendingStorageKey(gameCode));
      if (stored) {
        try {
          const parsed: PendingPlayer[] = JSON.parse(stored);
          setPendingPlayers(
            parsed.map((pending) => ({
              ...pending,
              key: pending.key ?? normalizeName(pending.name),
              link:
                pending.link ??
                `${window.location.origin}/player?join=${gameCode}&player=${encodeURIComponent(pending.name)}`
            }))
          );
        } catch {
          setPendingPlayers([]);
        }
      } else {
        setPendingPlayers([]);
      }
    }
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
    if (!gameCode || typeof window === 'undefined') {
      return;
    }
    localStorage.setItem(getPendingStorageKey(gameCode), JSON.stringify(pendingPlayers));
  }, [pendingPlayers, gameCode]);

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
      connected: player.status === 'connected',
      key: normalizeName(player.name)
    }));
    const uniquePlayersMap = new Map<string, DisplayPlayer>();
    normalizedPlayers.forEach((player) => {
      const key = player.key ?? normalizeName(player.name);
      if (!uniquePlayersMap.has(key)) {
        uniquePlayersMap.set(key, player);
      }
    });
    const dedupedPlayers = Array.from(uniquePlayersMap.values());
    setPlayers(dedupedPlayers);
    playersRef.current = dedupedPlayers;
    const connectedKeys = new Set(dedupedPlayers.map((player) => player.key ?? normalizeName(player.name)));
    setPendingPlayers((prev) => prev.filter((pendingPlayer) => !connectedKeys.has(pendingPlayer.key)));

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
    const inviteId = generateInviteId();
    const inviteKey = normalizeName(normalizedName);
    const link = `${window.location.origin}/player?join=${gameCode}&player=${encodeURIComponent(normalizedName)}`;
    setIssuedInvite({ id: inviteId, name: normalizedName, link });
    setPendingPlayers((prev) => {
      if (prev.some((player) => player.key === inviteKey)) {
        return prev;
      }
      return [...prev, { id: inviteId, name: normalizedName, link, key: inviteKey }];
    });
    toast.success('Invite ready', {
      description: `Share with ${normalizedName}`
    });
  };

  const copyInviteLink = () => {
    if (!issuedInvite) return;
    navigator.clipboard.writeText(issuedInvite.link);
    toast.success('Invite link copied');
  };

  const copyPendingInviteLink = (link?: string, name?: string) => {
    if (!link) return;
    navigator.clipboard.writeText(link);
    toast.success('Invite link copied', {
      description: name ? `Link for ${name}` : undefined
    });
  };

  const copyInviteCode = () => {
    if (!gameCode) return;
    navigator.clipboard.writeText(gameCode);
    toast.success('Join code copied');
  };

  const handleRegistrySelect = (playerId: string) => {
    if (!playerId) return;
    const selected = registryPlayers.find((player) => player.id === playerId);
    if (selected) {
      setInviteName(selected.name);
    }
  };

  const handleRegistryAdd = async () => {
    if (!newRegistryName.trim()) {
      toast.error('Enter a player name to save');
      return;
    }
    try {
      const profile = await createRegistryPlayer(newRegistryName.trim());
      setRegistryPlayers((prev) => {
        if (prev.some((player) => player.id === profile.id)) {
          return prev;
        }
        return [...prev, profile].sort((a, b) => b.totalWins - a.totalWins || a.name.localeCompare(b.name));
      });
      toast.success('Player saved', { description: profile.name });
      setNewRegistryName('');
    } catch (error) {
      toast.error((error as Error).message ?? 'Unable to save player');
    }
  };

  const buildPlayerLink = (name: string) => {
    if (!gameCode || typeof window === 'undefined') {
      return null;
    }
    return `${window.location.origin}/player?join=${gameCode}&player=${encodeURIComponent(name)}`;
  };

  const copyPlayerLink = (name: string) => {
    const link = buildPlayerLink(name);
    if (!link) return;
    navigator.clipboard.writeText(link);
    toast.success('Player link copied', {
      description: `Link for ${name}`
    });
  };

  const clearIssuedInvite = () => {
    setIssuedInvite(null);
    setInviteName('');
  };

  const roundStatusCopy: Record<typeof roundStatus, string> = {
    idle: 'Waiting for host to start the classic game',
    active: 'Round in progress',
    complete: 'Round finished'
  };

  const hasGame = Boolean(gameCode);
  const activePlayers = players.filter((player) => player.connected).length;
  const autoDrawActive = autoDrawEnabled && roundStatus === 'active';
  const leaderboard = useMemo(() => registryPlayers.slice(0, 5), [registryPlayers]);
  const recentWinners = useMemo(() => {
    return registryPlayers
      .filter((profile) => profile.totalWins > 0)
      .sort((a, b) => (b.lastPlayed ?? 0) - (a.lastPlayed ?? 0));
  }, [registryPlayers]);
  const totalRecentWinnerPages = Math.max(
    1,
    Math.ceil(Math.max(recentWinners.length, 1) / RECENT_WINNERS_PAGE_SIZE)
  );
  const pagedRecentWinners = useMemo(() => {
    const start = recentWinnersPage * RECENT_WINNERS_PAGE_SIZE;
    return recentWinners.slice(start, start + RECENT_WINNERS_PAGE_SIZE);
  }, [recentWinners, recentWinnersPage]);
  const recentWinnerPageNumbers = useMemo(() => {
    return Array.from({ length: totalRecentWinnerPages }, (_, index) => index);
  }, [totalRecentWinnerPages]);
  useEffect(() => {
    if (recentWinners.length === 0) {
      setRecentWinnersPage(0);
      return;
    }
    const maxPageIndex = Math.max(0, totalRecentWinnerPages - 1);
    if (recentWinnersPage > maxPageIndex) {
      setRecentWinnersPage(maxPageIndex);
    }
  }, [recentWinners, recentWinnersPage, totalRecentWinnerPages]);
  const displayedPlayers = useMemo<DisplayPlayer[]>(() => {
    const unique = new Map<string, DisplayPlayer>();
    players.forEach((player) => {
      const key = player.key ?? normalizeName(player.name);
      if (!unique.has(key)) {
        unique.set(key, player);
      }
    });
    pendingPlayers.forEach((pending) => {
      if (!unique.has(pending.key)) {
        unique.set(pending.key, {
          id: `pending-${pending.id}`,
          name: pending.name,
          connected: false,
          pending: true,
          pendingLink: pending.link,
          key: pending.key
        });
      }
    });
    return Array.from(unique.values());
  }, [players, pendingPlayers]);

  useEffect(() => {
    if (!autoDrawActive || !gameCode) return;
    const interval = setInterval(() => {
      console.log('[Host] Auto draw triggered');
      socket.emit('round:call-next', { gameCode });
    }, 8000);
    return () => clearInterval(interval);
  }, [autoDrawActive, socket, gameCode]);

  useEffect(() => {
    if (autoDrawEnabled && (roundStatus !== 'active' || winners.length > 0)) {
      setAutoDrawEnabled(false);
    }
  }, [autoDrawEnabled, roundStatus, winners.length]);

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
                disabled={isCreatingGame || (gameCode && roundStatus !== 'complete')}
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
                disabled={!hasGame || roundStatus !== 'active' || isCallingNumber || winners.length > 0}
              >
                Next Call
              </ActionButton>
              <ActionButton
                variant="danger"
                icon={<StopCircle size={20} />}
                onClick={handleEndRound}
                disabled={!hasGame || roundStatus !== 'active'}
              >
                End Game
              </ActionButton>
              <ActionButton
                variant="secondary"
                icon={<Zap size={20} />}
                onClick={() => setAutoDrawEnabled((prev) => !prev)}
                active={autoDrawEnabled}
                disabled={roundStatus !== 'active' || winners.length > 0}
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
              <div className={styles.registrySelector}>
                <label>Returning Players</label>
                <div className={styles.registryControls}>
                  <select
                    disabled={registryPlayers.length === 0 || isLoadingRegistry}
                    onChange={(e) => handleRegistrySelect(e.target.value)}
                    value=""
                  >
                    <option value="">Select saved player</option>
                    {registryPlayers.map((player) => (
                      <option key={player.id} value={player.id}>
                        {player.name} ({player.totalWins} wins)
                      </option>
                    ))}
                  </select>
                  <button type="button" onClick={loadRegistryPlayers} disabled={isLoadingRegistry}>
                    Refresh
                  </button>
                </div>
                <div className={styles.registryAddRow}>
                  <input
                    type="text"
                    placeholder="Add player to registry"
                    value={newRegistryName}
                    onChange={(e) => setNewRegistryName(e.target.value)}
                  />
                  <button type="button" onClick={handleRegistryAdd} disabled={!newRegistryName.trim()}>
                    Save
                  </button>
                </div>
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
                <span className={styles.emptyHint}>First player to call bingo ends the game</span>
              </div>
            )}
          </div>

          <div className={styles.recentWinners}>
            <h2 className={styles.sectionTitle}>Recent Winners</h2>
            {recentWinners.length > 0 ? (
              <>
                <div className={styles.recentWinnersList}>
                  {pagedRecentWinners.map((winner) => (
                    <div key={winner.id} className={styles.recentWinnerItem}>
                      <div>
                        <p className={styles.recentWinnerName}>{winner.name}</p>
                        <span className={styles.recentWinnerMeta}>
                          {winner.totalWins} win{winner.totalWins === 1 ? '' : 's'}
                        </span>
                      </div>
                      <span className={styles.recentWinnerTime}>{formatRelativeTime(winner.lastPlayed)}</span>
                    </div>
                  ))}
                </div>
                <div className={styles.recentWinnersPagination}>
                  <button
                    type="button"
                    onClick={() => setRecentWinnersPage((page) => Math.max(0, page - 1))}
                    disabled={recentWinnersPage === 0}
                  >
                    Previous
                  </button>
                  <div className={styles.recentWinnerPageButtons}>
                    {recentWinnerPageNumbers.map((index) => (
                      <button
                        key={index}
                        type="button"
                        onClick={() => setRecentWinnersPage(index)}
                        className={index === recentWinnersPage ? styles.recentWinnerPageActive : undefined}
                        disabled={index === recentWinnersPage}
                      >
                        {index + 1}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setRecentWinnersPage((page) => Math.min(totalRecentWinnerPages - 1, page + 1))}
                    disabled={recentWinnersPage >= totalRecentWinnerPages - 1}
                  >
                    Next
                  </button>
                </div>
              </>
            ) : (
              <p className={styles.recentWinnersEmpty}>Winners will appear after a game completes.</p>
            )}
          </div>

          <div className={styles.playerList}>
            <h2 className={styles.sectionTitle}>Players ({displayedPlayers.length})</h2>
            {displayedPlayers.length > 0 ? (
              <div className={styles.players}>
                {displayedPlayers.map((player) => (
                  <div key={player.id} className={styles.playerItem}>
                    <div
                      className={`${styles.statusDot} ${
                        player.pending ? styles.pending : player.connected ? styles.connected : styles.disconnected
                      }`}
                    />
                    <span className={styles.playerName}>{player.name}</span>
                    <div className={styles.playerActions}>
                      {player.pending && (
                        <span className={styles.pendingBadge}>Invited</span>
                      )}
                      <button
                        type="button"
                        className={styles.playerCopyButton}
                        onClick={() => {
                          if (player.pending && player.pendingLink) {
                            copyPendingInviteLink(player.pendingLink, player.name);
                          } else {
                            copyPlayerLink(player.name);
                          }
                        }}
                        title="Copy player link"
                      >
                        <Copy size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className={styles.emptyState}>
                <p>No players connected</p>
                <span className={styles.emptyHint}>Share the join link to bring players in</span>
              </div>
            )}
            <div className={styles.leaderboard}>
              <h3 className={styles.leaderboardTitle}>Top Winners</h3>
              {leaderboard.length > 0 ? (
                <ul>
                  {leaderboard.map((profile, index) => (
                    <li key={profile.id}>
                      <span className={styles.leaderboardRank}>{index + 1}</span>
                      <div className={styles.leaderboardInfo}>
                        <span className={styles.leaderboardName}>{profile.name}</span>
                        <span className={styles.leaderboardMeta}>{profile.totalWins} wins</span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.emptyLeaderboard}>No returning players yet</p>
              )}
            </div>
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
