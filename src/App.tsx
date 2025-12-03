import { useEffect, useState } from 'react';
import { Routes, Route, useNavigate, Navigate, Link, useLocation } from 'react-router-dom';
import JoinScreen from './components/player/JoinScreen';
import PlayerGameScreen from './components/player/PlayerGameScreen';
import RoundSummaryScreen from './components/player/RoundSummaryScreen';
import HostDashboard from './components/host/HostDashboard';
import AdminSignIn from './components/admin/AdminSignIn';
import TVDisplay from './components/tv/TVDisplay';
import styles from './styles/App.module.css';
import { useAnonymousAuth } from './hooks/useAnonymousAuth';
import { usePersistentPlayer } from './hooks/usePersistentPlayer';
import { SocketProvider } from './context/SocketContext';
import { Toaster } from './components/ui/sonner';
import type { ClassicGameSummary, PlayerCardPayload } from './types/game';

const ADMIN_AUTH_KEY = 'admin-authenticated';
const PLAYER_LAST_NAME_KEY = 'player-last-name';

type View = 'select' | 'player-join' | 'player-game' | 'player-summary' | 'admin-signin' | 'host' | 'tv';
type PlayerStage = 'join' | 'game' | 'summary';

export default function App() {
  const { user, status, error } = useAnonymousAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { session, saveSession, clearSession } = usePersistentPlayer();
  const goHome = () => {
    setHomeView('select');
    navigate('/');
  };
  const [homeView, setHomeView] = useState<View>('select');
  const [playerStage, setPlayerStage] = useState<PlayerStage>('join');
  const [playerName, setPlayerName] = useState('');
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [gameCode, setGameCode] = useState('');
  const [playerCard, setPlayerCard] = useState<PlayerCardPayload | null>(null);
  const [gameSummary, setGameSummary] = useState<ClassicGameSummary | null>(null);
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);

  useEffect(() => {
    if (user) {
      console.log('[App] Authenticated user ready', { uid: user.uid, view: homeView });
    }
  }, [user, homeView]);

  useEffect(() => {
    if (location.pathname === '/') {
      setHomeView('select');
      setPlayerStage('join');
    }
  }, [location.pathname]);

  useEffect(() => {
    if (!session) return;
    const params = new URLSearchParams(location.search);
    if (params.get('join')) {
      return;
    }
    setPlayerName(session.playerName);
    setGameCode(session.gameCode);
    setPlayerId(session.playerId);
    setPlayerCard(session.card);
    setPlayerStage('game');
    setHomeView('player-game');
  }, [session, location.search]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const storedAdmin = localStorage.getItem(ADMIN_AUTH_KEY);
    if (storedAdmin === 'true') {
      setIsAdminAuthenticated(true);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const joinParam = params.get('join');
    if (!joinParam) {
      return;
    }

    setPlayerStage('join');
    setHomeView('player-join');
    if (!location.pathname.startsWith('/player')) {
      navigate(`/player${location.search}`);
    }
  }, [location, navigate]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!params.get('join') || params.get('player')) {
      return;
    }
    if (!session?.playerName || typeof window === 'undefined') {
      return;
    }
    localStorage.setItem(PLAYER_LAST_NAME_KEY, session.playerName);
  }, [location.search, session]);

  const handleJoinGame = (name: string, code: string, id: string, card: PlayerCardPayload | null) => {
    setPlayerName(name);
    setGameCode(code);
    setPlayerId(id);
    setPlayerCard(card);
    saveSession({ playerName: name, gameCode: code, playerId: id, card });
    setGameSummary(null);
    setPlayerStage('game');
    setHomeView('player-game');
    console.log('[App] Player attempting to join game', { uid: user?.uid, name, code });
  };

  const handleRoundEnd = (summary: ClassicGameSummary) => {
    setGameSummary(summary);
    setPlayerStage('summary');
    setHomeView('player-summary');
  };

  const handleReturnToJoin = () => {
    clearSession();
    setPlayerStage('join');
    setHomeView('player-join');
    setPlayerId(null);
    setPlayerCard(null);
    setGameSummary(null);
    navigate('/player');
  };

  const handleEnterNextGame = () => {
    setGameSummary(null);
    setPlayerCard(null);
    setPlayerStage('game');
    setHomeView('player-game');
    navigate('/player');
  };

  const handleAdminSignIn = () => {
    setIsAdminAuthenticated(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem(ADMIN_AUTH_KEY, 'true');
    }
    setHomeView('host');
    console.log('[App] Admin sign-in success, switching to host view', { uid: user?.uid });
  };

  const handleBackToSelect = () => {
    clearSession();
    setPlayerStage('join');
    setPlayerId(null);
    setPlayerCard(null);
    setGameSummary(null);
    goHome();
    console.log('[App] Returning to view selector', { uid: user?.uid });
  };

  const renderPlayerExperience = (onBack: () => void) => {
    if (playerStage === 'join') {
      return <JoinScreen onJoin={handleJoinGame} onBack={onBack} />;
    }

    if (playerStage === 'summary') {
      return (
        <RoundSummaryScreen
          playerName={playerName}
          summary={gameSummary}
          gameCode={gameCode}
          onReturn={handleReturnToJoin}
          onNextGame={handleEnterNextGame}
          onBack={onBack}
        />
      );
    }

    return (
      <PlayerGameScreen
        playerName={playerName}
        gameCode={gameCode}
        playerId={playerId}
        card={playerCard}
        onRoundEnd={handleRoundEnd}
        onBack={onBack}
      />
    );
  };

  const renderHostExperience = (onBack: () => void) => {
    if (!isAdminAuthenticated) {
      return <AdminSignIn onSignIn={handleAdminSignIn} onBack={onBack} />;
    }
    return <HostDashboard onBack={onBack} />;
  };

  const renderTVExperience = (onBack: () => void) => <TVDisplay onBack={onBack} />;

  if (status === 'loading' || !user) {
    return (
      <div className={styles.authGate}>
        <div className={styles.authMessage}>
          <p className={styles.authTitle}>Preparing your secure seat…</p>
          <p className={styles.authDetails}>Hold tight while we reserve a device ID.</p>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className={styles.authGate}>
        <div className={styles.authMessage}>
          <p className={styles.authTitle}>We couldn’t start your session.</p>
          <p className={styles.authDetails}>{error ?? 'Unknown error occurred.'}</p>
          <button className={styles.authButton} onClick={() => window.location.reload()}>
            Try Again
          </button>
        </div>
      </div>
    );
  }

  const PlayerRouteElement = () => {
    return renderPlayerExperience(() => {
      setPlayerStage('join');
      goHome();
    });
  };

  const HostRouteElement = () => {
    return renderHostExperience(goHome);
  };

  const TVRouteElement = () => {
    return renderTVExperience(goHome);
  };

  return (
    <SocketProvider userId={user.uid}>
      <Routes>
        <Route
          path="/"
          element={
            <HomeView
              view={homeView}
              onSelectPlayer={() => {
                setPlayerStage('join');
                setHomeView('player-join');
                navigate('/player');
              }}
              onSelectHost={() => {
                setHomeView('admin-signin');
                navigate('/host');
              }}
              onSelectTV={() => {
                setHomeView('tv');
                navigate('/tv');
              }}
              renderPlayer={() => renderPlayerExperience(handleBackToSelect)}
              renderHost={() => renderHostExperience(handleBackToSelect)}
              renderTV={() => renderTVExperience(handleBackToSelect)}
              renderAdmin={() => <AdminSignIn onSignIn={handleAdminSignIn} onBack={handleBackToSelect} />}
            />
          }
        />
        <Route path="/player" element={<PlayerRouteElement />} />
        <Route path="/host" element={<HostRouteElement />} />
        <Route path="/tv" element={<TVRouteElement />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster richColors theme="dark" />
    </SocketProvider>
  );
}

interface HomeViewProps {
  view: View;
  onSelectPlayer: () => void;
  onSelectHost: () => void;
  onSelectTV: () => void;
  renderPlayer: () => JSX.Element;
  renderHost: () => JSX.Element;
  renderTV: () => JSX.Element;
  renderAdmin: () => JSX.Element;
}

function HomeView({
  view,
  onSelectPlayer,
  onSelectHost,
  onSelectTV,
  renderPlayer,
  renderHost,
  renderTV,
  renderAdmin
}: HomeViewProps) {
  return (
    <div className={styles.app}>
      {view === 'select' && (
        <div className={styles.viewSelector}>
          <div className={styles.selectorHeader}>
            <h1 className={styles.title}>AFTA Bingo</h1>
            <p className={styles.subtitle}>Select View</p>
          </div>
          <div className={styles.buttonGrid}>
            <button onClick={onSelectPlayer} className={styles.selectButton}>
              <span className={styles.icon}>📱</span>
              Player Mobile
            </button>
            <button onClick={onSelectHost} className={styles.selectButton}>
              <span className={styles.icon}>🖥️</span>
              Host Dashboard
            </button>
            <button onClick={onSelectTV} className={styles.selectButton}>
              <span className={styles.icon}>📺</span>
              TV Display
            </button>
          </div>
          <div className={styles.routeLinks}>
            <p>Prefer direct links?</p>
            <div>
              <Link to="/player">/player</Link>
              <Link to="/host">/host</Link>
              <Link to="/tv">/tv</Link>
            </div>
          </div>
        </div>
      )}

      {['player-join', 'player-game', 'player-summary'].includes(view) && renderPlayer()}

      {view === 'admin-signin' && renderAdmin()}

      {view === 'host' && renderHost()}

      {view === 'tv' && renderTV()}
    </div>
  );
}
