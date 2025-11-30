import { useEffect, useState } from 'react';
import JoinScreen from './components/player/JoinScreen';
import PlayerGameScreen from './components/player/PlayerGameScreen';
import RoundSummaryScreen from './components/player/RoundSummaryScreen';
import HostDashboard from './components/host/HostDashboard';
import AdminSignIn from './components/admin/AdminSignIn';
import TVDisplay from './components/tv/TVDisplay';
import styles from './styles/App.module.css';
import { useAnonymousAuth } from './hooks/useAnonymousAuth';
import { SocketProvider } from './context/SocketContext';
import { Toaster } from './components/ui/sonner';

type View = 'select' | 'player-join' | 'player-game' | 'player-summary' | 'admin-signin' | 'host' | 'tv';

export default function App() {
  const { user, status, error } = useAnonymousAuth();
  const [view, setView] = useState<View>('select');
  const [playerName, setPlayerName] = useState('');
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [gameCode, setGameCode] = useState('');
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);

  useEffect(() => {
    if (user) {
      console.log('[App] Authenticated user ready', { uid: user.uid, view });
    }
  }, [user, view]);

  const handleJoinGame = (name: string, code: string, id: string) => {
    setPlayerName(name);
    setGameCode(code);
    setPlayerId(id);
    setView('player-game');
    console.log('[App] Player attempting to join game', { uid: user?.uid, name, code });
  };

  const handleRoundEnd = () => {
    setView('player-summary');
  };

  const handleNextRound = () => {
    setView('player-game');
  };

  const handleAdminSignIn = () => {
    setIsAdminAuthenticated(true);
    setView('host');
    console.log('[App] Admin sign-in success, switching to host view', { uid: user?.uid });
  };

  const handleBackToSelect = () => {
    setView('select');
    setPlayerId(null);
    console.log('[App] Returning to view selector', { uid: user?.uid });
  };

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

  return (
    <SocketProvider userId={user.uid}>
      <>
      <div className={styles.app}>
      {view === 'select' && (
        <div className={styles.viewSelector}>
          <div className={styles.selectorHeader}>
            <h1 className={styles.title}>AFTA Bingo</h1>
            <p className={styles.subtitle}>Select View</p>
          </div>
          <div className={styles.buttonGrid}>
            <button onClick={() => setView('player-join')} className={styles.selectButton}>
              <span className={styles.icon}>📱</span>
              Player Mobile
            </button>
            <button onClick={() => setView('admin-signin')} className={styles.selectButton}>
              <span className={styles.icon}>🖥️</span>
              Host Dashboard
            </button>
            <button onClick={() => setView('tv')} className={styles.selectButton}>
              <span className={styles.icon}>📺</span>
              TV Display
            </button>
          </div>
        </div>
      )}

      {view === 'player-join' && (
        <JoinScreen onJoin={handleJoinGame} onBack={handleBackToSelect} />
      )}

      {view === 'player-game' && (
        <PlayerGameScreen 
          playerName={playerName}
          gameCode={gameCode}
          playerId={playerId}
          onRoundEnd={handleRoundEnd}
          onBack={handleBackToSelect}
        />
      )}

      {view === 'player-summary' && (
        <RoundSummaryScreen 
          playerName={playerName}
          onNextRound={handleNextRound}
          onBack={handleBackToSelect}
        />
      )}

      {view === 'admin-signin' && (
        <AdminSignIn onSignIn={handleAdminSignIn} onBack={handleBackToSelect} />
      )}

      {view === 'host' && (
        <HostDashboard onBack={handleBackToSelect} />
      )}

      {view === 'tv' && (
        <TVDisplay onBack={handleBackToSelect} />
      )}
      </div>
      <Toaster richColors theme="dark" />
      </>
    </SocketProvider>
  );
}
