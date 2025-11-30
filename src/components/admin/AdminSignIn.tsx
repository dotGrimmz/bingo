import { useState, useEffect, useRef } from 'react';
import gsap from 'gsap';
import styles from '../../styles/AdminSignIn.module.css';

interface AdminSignInProps {
  onSignIn: () => void;
  onBack: () => void;
}

export default function AdminSignIn({ onSignIn, onBack }: AdminSignInProps) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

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
    console.log('[Admin] Sign-in screen mounted');
    return () => console.log('[Admin] Sign-in screen unmounted');
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Simple password check for MVP - in production, use proper authentication
    if (password === 'admin123') {
      setError('');
      onSignIn();
      console.log('[Admin] Sign-in success');
    } else {
      setError('Invalid password');
      setPassword('');
      console.warn('[Admin] Invalid password attempt');
    }
  };

  return (
    <div className={styles.signInScreen}>
      <div className={styles.container} ref={containerRef}>
        <button onClick={onBack} className={styles.backButton}>
          ← Back
        </button>

        <div className={styles.header}>
          <h1 className={styles.logo}>AFTA Bingo</h1>
          <p className={styles.tagline}>Admin Access</p>
        </div>

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.inputGroup}>
            <label htmlFor="password" className={styles.label}>Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter admin password"
              className={styles.input}
              autoFocus
            />
            {error && <p className={styles.error}>{error}</p>}
          </div>

          <button 
            type="submit" 
            className={styles.signInButton}
            disabled={!password.trim()}
          >
            <span className={styles.buttonGlow}></span>
            <span className={styles.buttonText}>Sign In</span>
          </button>
        </form>

        <div className={styles.footer}>
          <p className={styles.hint}>Default password: admin123</p>
        </div>
      </div>
    </div>
  );
}
