import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import styles from '../../styles/BingoTile.module.css';

interface BingoTileProps {
  number: number | 'FREE';
  marked?: boolean;
  highlighted?: boolean;
  bonusAchieved?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export default function BingoTile({ 
  number, 
  marked = false, 
  highlighted = false,
  bonusAchieved = false,
  disabled = false,
  onClick 
}: BingoTileProps) {
  const tileRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (marked && tileRef.current) {
      // Pulse animation on mark
      gsap.fromTo(tileRef.current, 
        { scale: 1 },
        { 
          scale: 1.15,
          duration: 0.3,
          ease: 'back.out(2)',
          yoyo: true,
          repeat: 1
        }
      );
    }
  }, [marked]);

  useEffect(() => {
    if (bonusAchieved && tileRef.current) {
      // Halo ring pulse
      const ring = tileRef.current.querySelector(`.${styles.haloRing}`);
      if (ring) {
        gsap.to(ring, {
          scale: 1.2,
          opacity: 0.8,
          duration: 1,
          ease: 'power2.inOut',
          yoyo: true,
          repeat: -1
        });
      }
    }
  }, [bonusAchieved]);

  const isFree = number === 'FREE';

  return (
    <button
      ref={tileRef}
      className={`${styles.tile} ${marked ? styles.marked : ''} ${highlighted ? styles.highlighted : ''} ${bonusAchieved ? styles.bonusAchieved : ''} ${disabled ? styles.disabled : ''} ${isFree ? styles.free : ''}`}
      onClick={onClick}
      disabled={disabled}
    >
      {bonusAchieved && <div className={styles.haloRing}></div>}
      <div className={styles.content}>
        <span className={styles.number}>{number}</span>
      </div>
      {marked && <div className={styles.markedGlow}></div>}
      {isFree && <div className={styles.pulseRing}></div>}
    </button>
  );
}
