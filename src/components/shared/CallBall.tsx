import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import styles from '../../styles/CallBall.module.css';

interface CallBallProps {
  number: number;
  letter: string;
  size?: 'small' | 'medium' | 'large' | 'huge';
  animate?: boolean;
}

export default function CallBall({ number, letter, size = 'medium', animate = true }: CallBallProps) {
  const ballRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (animate && ballRef.current) {
      // Bounce-in animation
      gsap.fromTo(ballRef.current,
        { scale: 0, rotation: -180 },
        { 
          scale: 1, 
          rotation: 0,
          duration: 0.6,
          ease: 'back.out(1.7)'
        }
      );

      // Shimmer effect
      const shimmer = ballRef.current.querySelector(`.${styles.shimmer}`);
      if (shimmer) {
        gsap.to(shimmer, {
          rotation: 360,
          duration: 3,
          ease: 'none',
          repeat: -1
        });
      }
    }
  }, [animate, number]);

  return (
    <div ref={ballRef} className={`${styles.callBall} ${styles[size]}`}>
      <div className={styles.ballInner}>
        <div className={styles.shimmer}></div>
        <div className={styles.content}>
          <span className={styles.letter}>{letter}</span>
          <span className={styles.number}>{number}</span>
        </div>
      </div>
      <div className={styles.glow}></div>
    </div>
  );
}
