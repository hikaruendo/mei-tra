import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { BlowAction, BlowDeclaration, Player, TrumpType } from '@/types/game.types';
import {
  BLOW_MAX_PAIRS,
  getValidBlowPairValues,
  isBlowDeclarationValid,
} from '@meitra/game-client/blow';
import styles from './index.module.scss';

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
            {/* トランプ選択 */}
            <select
              value={selectedTrump || ''}
              onChange={(e) => setSelectedTrump(e.target.value as TrumpType)}
              className={`${styles.select} ${styles.trumpSelect}`}
              data-trump={selectedTrump || undefined}
              disabled={isDisabled}
            >
              <option value="">{t('selectTrump')}</option>
              <option className={styles.trumpOption} data-trump="tra" value="tra">{t('tra')}</option>
              <option className={styles.trumpOption} data-trump="herz" value="herz">{t('herz')}</option>
              <option className={styles.trumpOption} data-trump="daiya" value="daiya">{t('daiya')}</option>
              <option className={styles.trumpOption} data-trump="club" value="club">{t('club')}</option>
              <option className={styles.trumpOption} data-trump="zuppe" value="zuppe">{t('zuppe')}</option>
            </select>

            {/* ペア数選択 */}
            <select
              value={numberOfPairs || ''}
              onChange={(e) => {
                const value = e.target.value === '' ? 0 : parseInt(e.target.value);
                setNumberOfPairs(value);
              }}
              className={styles.select}
              disabled={isDisabled}
            >
              <option value="">{t('selectPairs')}</option>
              {validPairOptions.map((pair) => (
                <option key={pair} value={pair}>
                  {formatSetOption(pair)}
                </option>
              ))}
            </select>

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
