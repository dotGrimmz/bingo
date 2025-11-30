import { ReactNode } from 'react';
import styles from '../../styles/ActionButton.module.css';

interface ActionButtonProps {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  active?: boolean;
}

export default function ActionButton({ 
  children, 
  variant = 'primary', 
  icon,
  onClick, 
  disabled = false,
  active = false
}: ActionButtonProps) {
  return (
    <button
      className={`${styles.actionButton} ${styles[variant]} ${active ? styles.active : ''}`}
      onClick={onClick}
      disabled={disabled}
    >
      {icon && <span className={styles.icon}>{icon}</span>}
      <span className={styles.text}>{children}</span>
      <div className={styles.glow}></div>
    </button>
  );
}
