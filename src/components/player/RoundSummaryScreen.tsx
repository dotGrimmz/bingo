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

        <div className={styles.resultCard}>
          <div className={styles.resultHeader}>
            <div className={styles.badgeRing}>
              <span className={styles.badgeIcon}>{isWinner ? '🏆' : '🎯'}</span>
            </div>
            <div>
              <p className={styles.resultLabel}>{isWinner ? 'Champion' : 'Game Complete'}</p>
              <h1 className={styles.resultTitle}>{isWinner ? 'You called Bingo!' : 'Thanks for playing'}</h1>
              <p className={styles.resultSubtitle}>
                {isWinner ? 'Enjoy the spotlight.' : 'Another card is just a tap away.'}
              </p>
            </div>
          </div>

          <div className={styles.summaryGrid}>
            <div className={styles.summaryTile}>
              <p className={styles.tileLabel}>Diamond Payout</p>
              <p className={styles.tileValue}>{payout}</p>
            </div>
            <div className={styles.summaryTile}>
              <p className={styles.tileLabel}>Winner</p>
              <p className={styles.tileValue}>{isWinner ? playerName : winnerName ?? 'Pending'}</p>
            </div>
          </div>

          <div className={styles.resultNote}>
            {isWinner
              ? 'Your card locked and the host confirmed your bingo. Sit tight for the next round.'
              : winnerName
                ? `${winnerName} pocketed the prize. You’ll be back on the board soon.`
                : 'Host closed the game without a winner. Watch for the reboot.'}
          </div>
        </div>

        <div className={styles.actions}>
          {!nextRoundReady ? (
            <div className={styles.nextHint}>
              Waiting for host to start the next game…
            </div>
          ) : (
            <button className={styles.ctaButton} onClick={onNextGame}>
              <span className={styles.buttonGlow}></span>
              <span className={styles.buttonText}>Play Next Game</span>
            </button>
          )}
          <button className={styles.secondaryButton} onClick={onReturn}>
            Return to Join Screen
          </button>
        </div>
      </div>
    </div>
  );
}
