import BingoTile from './BingoTile';
import styles from '../../styles/BingoCard.module.css';

interface BingoCardProps {
  numbers: (number | 'FREE')[][];
  markedTiles: boolean[][];
  onTileClick?: (row: number, col: number) => void;
  cardNumber?: number;
  totalCards?: number;
  highlightedNumbers?: Set<number>;
}

export default function BingoCard({ 
  numbers, 
  markedTiles, 
  onTileClick,
  cardNumber = 1,
  totalCards = 1,
  highlightedNumbers
}: BingoCardProps) {
  const letters = ['B', 'I', 'N', 'G', 'O'];

  return (
    <div className={styles.cardContainer}>
      {totalCards > 1 && (
        <div className={styles.cardHeader}>
          <span className={styles.cardTitle}>Card {cardNumber} of {totalCards}</span>
        </div>
      )}
      
      <div className={styles.card}>
        <div className={styles.columnHeaders}>
          {letters.map((letter) => (
            <div key={letter} className={styles.columnHeader}>
              {letter}
            </div>
          ))}
        </div>

        <div className={styles.grid}>
          {numbers.map((row, rowIndex) => (
            <div key={rowIndex} className={styles.row}>
              {row.map((number, colIndex) => (
                <BingoTile
                  key={`${rowIndex}-${colIndex}`}
                  number={number}
                  marked={markedTiles[rowIndex][colIndex]}
                  highlighted={
                    typeof number === 'number' &&
                    highlightedNumbers?.has(number) &&
                    !markedTiles[rowIndex][colIndex]
                  }
                  onClick={() => onTileClick?.(rowIndex, colIndex)}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
