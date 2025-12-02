import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import styles from '../../styles/RoundSummaryScreen.module.css';
import { ArrowLeft } from 'lucide-react';
import type { ClassicGameSummary } from '../../types/game';
import { useSocket } from '../../context/SocketContext';

interface RoundSummaryScreenProps {
  playerName: string;
  summary: ClassicGameSummary | null;
  gameCode: string;
  onReturn: () => void;
  onNextGame: () => void;
  onBack: () => void;
}

export default function RoundSummaryScreen({ playerName, summary, gameCode, onReturn, onNextGame, onBack }: RoundSummaryScreenProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [nextRoundReady, setNextRoundReady] = useState(false);
  const socket = useSocket();
  const isWinner = summary?.playerWon ?? false;
  const winnerName = summary?.winnerName;
  const payout = summary?.payout ?? 0;

  useEffect(() => {
    if (containerRef.current) {
      gsap.from(containerRef.current.children, {
        opacity: 0,
        y: 40,
        duration: 0.6,
        stagger: 0.15,
        ease: 'power3.out'
      });
    }
  }, []);

  useEffect(() => {
    const handleRoundStarted = () => {
      setNextRoundReady(true);
    };

    socket.on('round:started', handleRoundStarted);
    return () => {
      socket.off('round:started', handleRoundStarted);
    };
  }, [socket, gameCode]);

  return (
    <div className={styles.summaryScreen}>
      <div className={styles.container} ref={containerRef}>
        <button onClick={onBack} className={styles.backButton}>
          <ArrowLeft size={20} />
        </button>

        <div className={styles.header}>
          <div className={styles.placementBadge}>
            <span className={styles.placementEmoji}>{isWinner ? '🏆' : '🎉'}</span>
          </div>
          <h1 className={styles.title}>{isWinner ? 'Bingo Champion!' : 'Game Complete'}</h1>
          <p className={styles.player}>{isWinner ? playerName : winnerName ?? 'No winner announced'}</p>
        </div>

        <div className={styles.statsCard}>
          <div className={styles.roundPoints}>
            <span className={styles.label}>Diamond Payout</span>
            <span className={styles.points}>{payout} Diamonds</span>
          </div>
        </div>

        <div className={styles.total}>
          <p className={styles.totalLabel}>{isWinner ? 'Celebrate!' : 'Better luck next time'}</p>
          <p className={styles.totalPoints}>
            {isWinner
              ? `You earned ${payout} diamonds.`
              : winnerName
                ? `${winnerName} takes home ${payout} diamonds.`
                : 'The host ended the game without a bingo.'}
          </p>
        </div>

        {!nextRoundReady ? (
          <p className={styles.countdownLabel}>Waiting for host to start the next game…</p>
        ) : (
          <button className={styles.continueButton} onClick={onNextGame}>
            <span className={styles.buttonGlow}></span>
            <span className={styles.buttonText}>Play Next Game</span>
          </button>
        )}

        <button className={styles.continueButton} onClick={onReturn}>
          <span className={styles.buttonGlow}></span>
          <span className={styles.buttonText}>Return to Join Screen</span>
        </button>
      </div>
    </div>
  );
}
