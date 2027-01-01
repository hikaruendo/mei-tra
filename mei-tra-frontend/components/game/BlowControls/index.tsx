import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { BlowAction, BlowDeclaration, Player, TrumpType } from '@/types/game.types';
import {
  BLOW_MAX_PAIRS,
  getValidBlowPairValues,
  isBlowDeclarationValid,
} from '@meitra/game-client/blow';
import styles from './index.module.scss';

// 弱い順。モバイルの並びと同じ。
const TRUMP_ORDER: TrumpType[] = ['zuppe', 'club', 'daiya', 'herz', 'tra'];

interface BlowControlsProps {
  isCurrentPlayer: boolean;
  whoseTurn: string | null;
  selectedTrump: TrumpType | null;
  setSelectedTrump: (trump: TrumpType | null) => void;
  numberOfPairs: number;
  setNumberOfPairs: (pairs: number) => void;
  declareBlow: () => void;
  passBlow: () => void;
  blowDeclarations: BlowDeclaration[];
  blowActionHistory: BlowAction[];
  currentHighestDeclaration: BlowDeclaration | null;
  players: Player[];
}

export function BlowControls({
  isCurrentPlayer,
  whoseTurn,
  selectedTrump,
  setSelectedTrump,
  numberOfPairs,
  setNumberOfPairs,
  declareBlow,
  passBlow,
  blowDeclarations,
  blowActionHistory,
  currentHighestDeclaration,
  players,
}: BlowControlsProps) {
  const t = useTranslations('blowControls');
  const currentPlayerName = players.find(p => p.seatId === whoseTurn)?.name;
  const playerMap = new Map<string, Player>(
    players.map((player) => [player.seatId, player]),
  );
  const currentPlayer =
    isCurrentPlayer && whoseTurn ? playerMap.get(whoseTurn) : undefined;
  const currentPlayerAlreadyActed =
    !!currentPlayer &&
    (currentPlayer.isPasser ||
      blowDeclarations.some((declaration) => declaration.seatId === currentPlayer.seatId) ||
      blowActionHistory.some((action) => action.seatId === currentPlayer.seatId));

  // 宣言処理
  const handleDeclare = () => {
    if (!isCurrentPlayer) return;
    declareBlow();
    // フォームのリセット
    setSelectedTrump(null);
    setNumberOfPairs(0);
  };

  // パス処理
  const handlePass = () => {
    if (!isCurrentPlayer) return;
    passBlow();
  };

  const formatSetOption = (pair: number) =>
    pair === BLOW_MAX_PAIRS ? t('slami') : `${pair}${t('pairs')}`;

  // 宣言アイテムのクラス名を生成
  const getDeclarationItemClassName = (declaration?: BlowDeclaration) => {
    if (!declaration) return '';

    const isLatestDeclaration = declaration === blowDeclarations[blowDeclarations.length - 1];
    const isHighestDeclaration = currentHighestDeclaration && 
      declaration.seatId === currentHighestDeclaration.seatId &&
      declaration.trumpType === currentHighestDeclaration.trumpType &&
      declaration.numberOfPairs === currentHighestDeclaration.numberOfPairs;

    return `${styles.declarationItem} ${
      isLatestDeclaration ? styles.animateSlideIn : ''
    } ${isHighestDeclaration ? styles.highest : ''}`;
  };

  // コントロールが無効かどうか
  const isDisabled = !isCurrentPlayer || currentPlayerAlreadyActed;
  const isSelectedDeclarationValid =
    selectedTrump !== null &&
    isBlowDeclarationValid(
      selectedTrump,
      numberOfPairs,
      currentHighestDeclaration,
    );

  useEffect(() => {
    if (selectedTrump && numberOfPairs > 0 && !isSelectedDeclarationValid) {
      setNumberOfPairs(0);
    }
  }, [
    selectedTrump,
    numberOfPairs,
    isSelectedDeclarationValid,
    setNumberOfPairs,
  ]);
  
  // 有効なペア数選択肢
  const validPairOptions = getValidBlowPairValues(
    currentHighestDeclaration,
    selectedTrump,
  );
  const chronologicalDeclarations = [...blowActionHistory].sort(
    (a, b) => a.timestamp - b.timestamp,
  );

  return (
    <div className={styles.blowControlsContainer} data-game-area="blow-controls">
      <div className={styles.content}>
        <div className={styles.title}>
          <div
            className={`${styles.currentTurn} ${isCurrentPlayer ? styles.active : styles.inactive}`}
            title={currentPlayerName ?? undefined}
          >
            {t('currentTurn')} {currentPlayerName}
          </div>
        </div>

        <div className={styles.controls}>
          <div className={styles.controlsRow}>
            <div
              role="group"
              aria-label={t('selectTrump')}
              className={styles.trumpOptions}
            >
              {TRUMP_ORDER.map((trump) => (
                <button
                  key={trump}
                  type="button"
                  data-trump={trump}
                  aria-pressed={selectedTrump === trump}
                  onClick={() => setSelectedTrump(trump)}
                  disabled={isDisabled}
                  className={`${styles.optionButton} ${selectedTrump === trump ? styles.selected : ''}`}
                >
                  {t(trump)}
                </button>
              ))}
            </div>

            <div
              role="group"
              aria-label={t('selectPairs')}
              className={styles.pairOptions}
            >
              {validPairOptions.map((pair) => (
                <button
                  key={pair}
                  type="button"
                  aria-pressed={numberOfPairs === pair}
                  onClick={() => setNumberOfPairs(pair)}
                  disabled={isDisabled}
                  className={`${styles.optionButton} ${numberOfPairs === pair ? styles.selected : ''}`}
                >
                  {formatSetOption(pair)}
                </button>
              ))}
            </div>

            {/* アクションボタン */}
            <div className={styles.buttonGroup}>
              <button
                onClick={handleDeclare}
                disabled={!isSelectedDeclarationValid || isDisabled}
                className={`${styles.button} ${styles.declareButton}`}
              >
                {t('declare')}
              </button>

              <button
                onClick={handlePass}
                disabled={isDisabled}
                className={`${styles.button} ${styles.passButton}`}
              >
                {t('pass')}
              </button>
            </div>
          </div>
        </div>

        {/* 宣言リスト */}
        <div className={styles.declarations}>
          <div className={styles.declarationList}>
            {chronologicalDeclarations.map((entry, index) => {
              const player = playerMap.get(entry.seatId);
              const playerName = player?.name ?? entry.seatId;

              if (entry.type === 'pass') {
                return (
                  <div
                    key={`pass-${entry.seatId}-${index}`}
                    className={`${styles.declarationItem} ${styles.pass}`}
                    title={`${playerName}: ${t('passed')}`}
                  >
                    <span className={styles.declarationPlayerName}>
                      {playerName}
                    </span>
                    <span className={styles.declarationSeparator}>:</span>
                    <span className={styles.declarationText}>
                      {t('passed')}
                    </span>
                  </div>
                );
              }

              const declaration = {
                seatId: entry.seatId,
                trumpType: entry.trumpType,
                numberOfPairs: entry.numberOfPairs,
                timestamp: entry.timestamp,
              } as BlowDeclaration;

              return (
                <div
                  key={`${entry.seatId}-${entry.timestamp}`}
                  className={getDeclarationItemClassName(declaration)}
                  title={`${playerName}: ${entry.trumpType ? t(entry.trumpType) : ''} ${formatSetOption(declaration.numberOfPairs)}`}
                >
                  <span className={styles.declarationPlayerName}>
                    {playerName}
                  </span>
                  <span className={styles.declarationSeparator}>:</span>
                  <span className={styles.declarationText}>
                    {entry.trumpType ? (
                      <span className={styles.trumpLabel} data-trump={entry.trumpType}>
                        {t(entry.trumpType)}
                      </span>
                    ) : null}{' '}
                    {formatSetOption(declaration.numberOfPairs)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
