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
    expect(container.querySelectorAll('span')).toHaveLength(4);
  });
});
