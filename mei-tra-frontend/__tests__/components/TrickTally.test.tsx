import { render, screen } from '@testing-library/react';
import { TrickTally } from '@/components/game/TrickTally';

const labels: Record<string, string> = { teamRed: 'Red', teamBlack: 'Black' };
jest.mock('next-intl', () => ({
  useTranslations: () => (key: string, values?: { count: number }) =>
    key === 'unit' ? (values?.count === 1 ? 'trick' : 'tricks') : labels[key],
}));

const renderTally = (props: React.ComponentProps<typeof TrickTally>) =>
  render(<TrickTally {...props} />);

describe('TrickTally', () => {
  it('shows each team its own count, and zero before the first trick', () => {
    renderTally({ counts: { 0: 1, 1: 0 } });

    expect(screen.getByRole('img', { name: 'Red 1 trick' })).toHaveTextContent('Red1trick');
    expect(screen.getByRole('img', { name: 'Black 0 tricks' })).toHaveTextContent('Black0tricks');
  });

  it('shows the team colour instead of a long name, and still reads the name out', () => {
    renderTally({ counts: { 0: 3, 1: 2 }, teamNames: { 0: 'A very long team name', 1: 'B' } });

    expect(screen.getByRole('img', { name: 'A very long team name 3 tricks' })).toHaveTextContent('Red3tricks');
  });
});
