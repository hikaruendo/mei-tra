import { render, screen } from '@testing-library/react';
import { SuitMarks } from '@/components/game/SuitMarks';
import styles from '@/components/game/SuitMarks/index.module.scss';

describe('SuitMarks', () => {
  it('colours only the marks and keeps the sentence', () => {
    const { container } = render(
      <p>
        <SuitMarks>ヘル（♥）とダイヤ（♦）、ズッペ（♠）とクラブ（♣）</SuitMarks>
      </p>,
    );

    expect(container).toHaveTextContent('ヘル（♥）とダイヤ（♦）、ズッペ（♠）とクラブ（♣）');
    for (const mark of ['♥', '♦']) expect(screen.getByText(mark)).toHaveClass(styles.red);
    for (const mark of ['♠', '♣']) expect(screen.getByText(mark)).toHaveClass(styles.black);
    expect(container.querySelectorAll('span > span')).toHaveLength(4);
  });

  it('stays one item inside a flex parent, so a long sentence wraps as text', () => {
    render(
      <div data-testid="chip" style={{ display: 'inline-flex' }}>
        <SuitMarks>場札: J♠, 10♥</SuitMarks>
      </div>,
    );

    expect(screen.getByTestId('chip').childNodes).toHaveLength(1);
  });
});
