/** @jest-environment node */
import path from 'node:path';
import { compile } from 'sass';

// On wide screens the field takes the height the hands leave. A hand that
// collapses when its last card is played, or a seat that grows on its turn,
// resizes the field in the middle of a round.
const css = compile(path.join(process.cwd(), 'components/game/PlayerHand/index.module.scss')).css
  .replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].map(([, selector, body]) => ({
  selector: selector.trim(),
  body,
}));

it('keeps the bottom hand area as tall as a card when no card is left', () => {
  const spacers = rules.filter(({ selector }) => selector.endsWith('.handContainer::before'));
  expect(spacers.map(({ selector }) => selector)).toEqual([
    '.playerPosition.bottom .handContainer::before',
    ':global(html[data-font-size="xlarge"]) .playerPosition.bottom .handContainer::before',
  ]);
  expect(spacers[0].body).toContain('height: calc(var(--player-hand-card-scaled-width) * 1.5)');
  expect(spacers[1].body).toContain('height: calc(var(--large-hand-width) * 1.5)');
});

it('adds no height to a seat on its turn', () => {
  const takenCount = rules.filter(({ selector }) => selector === '.currentTurn .takenCount');
  expect(takenCount.length).toBeGreaterThan(0);
  takenCount.forEach(({ body }) => expect(body).not.toMatch(/(?:^|[;\s])border\s*:/));
});
