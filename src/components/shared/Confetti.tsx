import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import styles from '../../styles/Confetti.module.css';

interface ConfettiProps {
  placement: 1 | 2 | 3;
}

export default function Confetti({ placement }: ConfettiProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (containerRef.current && textRef.current) {
      // Confetti particles
      const particles = containerRef.current.querySelectorAll(`.${styles.particle}`);
      particles.forEach((particle, index) => {
        const angle = (index / particles.length) * Math.PI * 2;
        const distance = 300 + Math.random() * 200;
        const x = Math.cos(angle) * distance;
        const y = Math.sin(angle) * distance;

        gsap.fromTo(particle,
          { 
            x: 0, 
            y: 0, 
            scale: 0, 
            rotation: 0,
            opacity: 1
          },
          {
            x,
            y,
            scale: 1,
            rotation: Math.random() * 720 - 360,
            opacity: 0,
            duration: 2,
            ease: 'power2.out',
            delay: Math.random() * 0.2
          }
        );
      });

      // Text animation
      gsap.fromTo(textRef.current,
        { scale: 0, rotation: -180 },
        { 
          scale: 1, 
          rotation: 0,
          duration: 0.6,
          ease: 'back.out(2)'
        }
      );

      gsap.to(textRef.current, {
        scale: 1.1,
        duration: 0.5,
        ease: 'power2.inOut',
        yoyo: true,
        repeat: -1
      });
    }
  }, []);

  const placementColors = {
    1: { bg: 'rgba(255, 215, 0, 0.2)', border: '#FFD700', glow: 'rgba(255, 215, 0, 0.8)' },
    2: { bg: 'rgba(192, 192, 192, 0.2)', border: '#C0C0C0', glow: 'rgba(192, 192, 192, 0.8)' },
    3: { bg: 'rgba(205, 127, 50, 0.2)', border: '#CD7F32', glow: 'rgba(205, 127, 50, 0.8)' }
  };

  const colors = placementColors[placement];

  return (
    <div className={styles.confettiContainer} ref={containerRef}>
      <div className={styles.confetti}>
        {[...Array(50)].map((_, i) => (
          <div 
            key={i} 
            className={styles.particle}
            style={{
              backgroundColor: i % 2 === 0 ? '#39FF14' : '#4EC9FF'
            }}
          />
        ))}
      </div>

      <div 
        ref={textRef} 
        className={styles.bingoText}
        style={{
          backgroundColor: colors.bg,
          borderColor: colors.border,
          boxShadow: `0 0 60px ${colors.glow}`
        }}
      >
        <div className={styles.textContent}>
          <h1 className={styles.title}>BINGO!</h1>
          <div 
            className={styles.badge}
            style={{
              backgroundColor: colors.border,
              boxShadow: `0 0 30px ${colors.glow}`
            }}
          >
            <span className={styles.badgeText}>
              {placement === 1 ? '1st Place' : placement === 2 ? '2nd Place' : '3rd Place'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
