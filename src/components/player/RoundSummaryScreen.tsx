import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import styles from '../../styles/RoundSummaryScreen.module.css';
import { ArrowLeft } from 'lucide-react';

interface RoundSummaryScreenProps {
  playerName: string;
  onNextRound: () => void;
  onBack: () => void;
}

export default function RoundSummaryScreen({ playerName, onNextRound, onBack }: RoundSummaryScreenProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const countdownRef = useRef<HTMLDivElement>(null);
  const [countdown, setCountdown] = useState(10);

  const roundStats = {
    roundPoints: 500,
    placement: 1 as 1 | 2 | 3,
    nextRound: 3
  };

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
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          onNextRound();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [onNextRound]);

  useEffect(() => {
    if (countdownRef.current) {
      gsap.fromTo(countdownRef.current,
        { scale: 1.2 },
        { 
          scale: 1,
          duration: 0.3,
          ease: 'back.out(2)'
        }
      );
    }
  }, [countdown]);

  const placementLabels = {
    1: { emoji: '🥇', text: '1st Place!' },
    2: { emoji: '🥈', text: '2nd Place!' },
    3: { emoji: '🥉', text: '3rd Place!' }
  };

  return (
    <div className={styles.summaryScreen}>
      <div className={styles.container} ref={containerRef}>
        <button onClick={onBack} className={styles.backButton}>
          <ArrowLeft size={20} />
        </button>

        <div className={styles.header}>
          <div className={styles.placementBadge}>
            <span className={styles.placementEmoji}>{placementLabels[roundStats.placement].emoji}</span>
          </div>
          <h1 className={styles.title}>{placementLabels[roundStats.placement].text}</h1>
          <p className={styles.player}>{playerName}</p>
        </div>

        <div className={styles.statsCard}>
          <div className={styles.roundPoints}>
            <span className={styles.label}>Round Points</span>
            <span className={styles.points}>+{roundStats.roundPoints}</span>
          </div>
        </div>

        <div className={styles.countdown}>
          <p className={styles.countdownLabel}>Next Round In</p>
          <div className={styles.countdownNumber} ref={countdownRef}>
            <span className={styles.number}>{countdown}</span>
          </div>
        </div>

        <button className={styles.continueButton} onClick={onNextRound}>
          <span className={styles.buttonGlow}></span>
          <span className={styles.buttonText}>Continue Now</span>
        </button>
      </div>
    </div>
  );
}
