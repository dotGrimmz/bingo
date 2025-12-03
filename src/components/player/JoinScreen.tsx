import { useState, useEffect, useRef } from 'react';
import gsap from 'gsap';
import styles from '../../styles/JoinScreen.module.css';
import { ArrowLeft } from 'lucide-react';
import { getGameState, getRegistryPlayers } from '../../lib/apiClient';
import type { PlayerRegistryProfile } from '../../lib/apiClient';
import { useSocket } from '../../context/SocketContext';
import type { PlayerCardPayload } from '../../types/game';

const LAST_PLAYER_NAME_KEY = 'player-last-name';

interface JoinScreenProps {
  onJoin: (name: string, code: string, playerId: string, card: PlayerCardPayload | null) => void;
  onBack: () => void;
}

interface PlayerJoinResponse {
  ok: boolean;
  message?: string;
  player?: {
    id: string;
    card?: PlayerCardPayload;
  };
}

export default function JoinScreen({ onJoin, onBack }: JoinScreenProps) {
  const [displayName, setDisplayName] = useState('');
  const [gameCode, setGameCode] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [validationError, setValidationError] = useState('');
  const [registryPlayers, setRegistryPlayers] = useState<PlayerRegistryProfile[]>([]);
  const [isLoadingRegistry, setIsLoadingRegistry] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const sparklesRef = useRef<HTMLDivElement>(null);
  const socket = useSocket();

  useEffect(() => {
    // Entrance animation
    if (containerRef.current) {
      gsap.from(containerRef.current.children, {
        opacity: 0,
        y: 30,
        duration: 0.8,
        stagger: 0.2,
        ease: 'power3.out'
      });
    }

    // Sparkle animation
    if (sparklesRef.current) {
      const sparkles = sparklesRef.current.children;
      gsap.to(sparkles, {
        scale: 1.5,
        opacity: 0,
        duration: 2,
        stagger: 0.3,
        repeat: -1,
        ease: 'power2.out'
      });
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeParam = params.get('join')?.toUpperCase() ?? '';
    const nameParam = params.get('player') ?? '';
    if (codeParam) {
      setGameCode(codeParam);
    }
    if (nameParam) {
      setDisplayName(nameParam.slice(0, 20));
    } else if (typeof window !== 'undefined') {
      const storedName = localStorage.getItem(LAST_PLAYER_NAME_KEY);
      if (storedName) {
        setDisplayName(storedName.slice(0, 20));
      }
    }
  }, []);

  useEffect(() => {
    setIsLoadingRegistry(true);
    getRegistryPlayers()
      .then((players) => setRegistryPlayers(players))
      .catch(() => {
        setRegistryPlayers([]);
      })
      .finally(() => setIsLoadingRegistry(false));
  }, []);

const LAST_PLAYER_NAME_KEY = 'player-last-name';

const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim() || !gameCode.trim()) return;

    setIsValidating(true);
    setValidationError('');
    try {
      const state = await getGameState(gameCode);
      if (state.mode === 'classic' && state.round && state.round.status === 'complete') {
        throw new Error('This game has already finished.');
      }
      console.log('[Player] Game code validated', { code: gameCode });
      const joinCode = gameCode.trim().toUpperCase();

      await new Promise<void>((resolve, reject) => {
        socket.emit('player:join', { gameCode: joinCode, playerName: displayName.trim() }, (response: PlayerJoinResponse) => {
          if (response?.ok && response.player) {
            onJoin(displayName.trim(), joinCode, response.player.id, response.player.card ?? null);
            if (typeof window !== 'undefined') {
              const normalized = displayName.trim();
              const existing = localStorage.getItem(LAST_PLAYER_NAME_KEY);
              if (normalized && existing !== normalized) {
                localStorage.setItem(LAST_PLAYER_NAME_KEY, normalized);
              }
            }
            resolve();
          } else {
            reject(new Error(response?.message ?? 'Unable to join game.'));
          }
        });
      });
    } catch (err) {
      const message = (err as Error).message || 'Unable to find an active game.';
      setValidationError(message);
      console.warn('[Player] Game code validation failed', { code: gameCode, message });
    } finally {
      setIsValidating(false);
    }
  };

  return (
    <div className={styles.joinScreen}>
      <div className={styles.sparkles} ref={sparklesRef}>
        {[...Array(8)].map((_, i) => (
          <div key={i} className={styles.sparkle} style={{
            left: `${Math.random() * 100}%`,
            top: `${Math.random() * 100}%`,
          }} />
        ))}
      </div>

      <div className={styles.container} ref={containerRef}>
        <button onClick={onBack} className={styles.backButton}>
          <ArrowLeft size={20} />
        </button>

        <div className={styles.header}>
          <h1 className={styles.logo}>AFTA Bingo</h1>
          <p className={styles.tagline}>Join the excitement</p>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.inputGroup}>
            <label htmlFor="gameCode" className={styles.label}>Game Code</label>
            <input
              id="gameCode"
              type="text"
              value={gameCode}
              onChange={(e) => setGameCode(e.target.value.toUpperCase())}
              placeholder="Enter game code"
              className={styles.input}
              maxLength={6}
            />
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="displayName" className={styles.label}>Display Name</label>
            <input
              id="displayName"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Enter your name"
              className={styles.input}
              maxLength={20}
            />
            {registryPlayers.length > 0 && (
              <div className={styles.returningGroup}>
                <label className={styles.secondaryLabel}>Returning players</label>
                <select
                  className={styles.dropdown}
                  disabled={isLoadingRegistry}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const player = registryPlayers.find((profile) => profile.id === e.target.value);
                    if (player) {
                      setDisplayName(player.name);
                    }
                    e.target.value = '';
                  }}
                  defaultValue=""
                >
                  <option value="">Select saved name</option>
                  {registryPlayers.map((player) => (
                    <option key={player.id} value={player.id}>
                      {player.name} ({player.totalWins} wins)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {validationError && (
            <p className={styles.errorMessage} role="alert">
              {validationError}
            </p>
          )}

          <button 
            type="submit" 
            className={styles.joinButton}
            disabled={!displayName.trim() || !gameCode.trim() || isValidating}
          >
            <span className={styles.buttonGlow}></span>
            <span className={styles.buttonText}>
              {isValidating ? 'Checking...' : 'Join Game'}
            </span>
          </button>
        </form>

        <div className={styles.footer}>
          <p className={styles.hint}>Ready to play?</p>
        </div>
      </div>
    </div>
  );
}
