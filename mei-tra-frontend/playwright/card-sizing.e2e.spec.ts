import { test, expect } from '@playwright/test';
import { compile } from 'sass';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// 実際のSCSSを読み込み、サイズと見切れをブラウザのレイアウト計算で検証する。
const root = path.resolve(__dirname, '..');
const cssModule = (file: string, prefix: string) => compile(path.join(root, file)).css
  .replace(/:global\(([^)]+)\)/g, '$1')
  .replace(/\.([a-zA-Z_][\w-]*)/g, `.${prefix}-$1`);
const styles = [
  compile(path.join(root, 'app/globals.scss')).css,
  readFileSync(path.join(root, 'app/[locale]/index.module.css'), 'utf8').replace(/:global\(([^)]+)\)/g, '$1'),
  cssModule('components/game/GameTable/index.module.scss', 'table'),
  cssModule('components/game/PlayerHand/index.module.scss', 'hand'),
  cssModule('components/game/PlayerAvatar/index.module.scss', 'avatar'),
  cssModule('components/game/GameField/index.module.scss', 'field'),
  cssModule('components/game/PreGameTable/index.module.scss', 'lobby'),
  cssModule('components/game/CompletedFields/index.module.scss', 'taken'),
  cssModule('components/game/GameInfo/index.module.scss', 'info'),
  cssModule('components/game/TrickTally/index.module.scss', 'tally'),
  cssModule('components/tutorial/TutorialGame/index.module.scss', 'tutorial'),
  cssModule('components/game/GameDock.module.scss', 'dock'),
  cssModule('components/game/StartPlayerJanken/index.module.scss', 'janken'),
].join('\n');

const fixture = (count: number, preset: string, selected = -1) => {
  const cards = Array.from({ length: count }, (_, i) => {
    const distance = (i - (count - 1) / 2) / Math.max((count - 1) / 2, 1);
    return `<div data-testid="hand-card" class="hand-card ${i === selected ? 'hand-selected' : ''}"
      style="--card-total:${count};--card-rotation:${distance * 15}deg;--card-translate-y:${distance ** 2 * 18}px">A♠</div>`;
  }).join('');
  return `<html data-font-size="${preset}"><head><style>${styles}</style></head><body>
    <div class="gameWrapper activeGameWrapper"><div class="table-gameTable"><div class="table-playerPositions">
      ${['top', 'left', 'right'].map(seat => `<div class="hand-playerPosition hand-${seat}"><div class="hand-playerInfo"><div class="hand-playerInfoGroup"><div class="hand-playerInfoContainer">Player</div></div></div></div>`).join('')}
      <div class="field-fieldContainer"><div class="field-fieldContainerOuter"><div class="field-fieldContainerInner">
        ${['left', 'top', 'right', 'bottom'].map(seat => `<div class="field-playedCard field-${seat}"><div data-testid="field-card" class="field-card">A♠</div></div>`).join('')}
      </div></div></div>
      <div class="hand-playerPosition hand-bottom"><div class="hand-playerInfo" style="--card-total:${count}">
        <div class="hand-playerInfoGroup"><div class="hand-playerInfoContainer">Player</div></div>
        <div class="hand-handContainer" style="--player-hand-card-base-width:80px;--player-hand-card-base-overlap:-15px">${cards}</div>
        <div class="hand-completedFields"></div>
        <div data-testid="overlay-anchor" style="position:fixed;top:0;left:0;width:1px;height:1px"></div>
      </div></div>
    </div></div></div></body></html>`;
};

// 場の札は席が残した高さで決まる。席の枠が86pxより高くなると、低い画面で場の札が縮む。
for (const [width, height] of [[1440, 780], [1280, 720]]) {
  test(`席の枠は場の札を縮めない高さに収まる ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.setContent(fixture(10, 'standard'));
    await page.locator('.hand-playerInfoContainer').evaluateAll(seats => seats.forEach(seat => {
      seat.innerHTML = '<div class="hand-playerAvatar"><div class="avatar-playerAvatar avatar-small"><div class="avatar-avatarContainer"></div><div class="playerName avatar-playerName">Player</div></div></div><div class="hand-playerInfoBadges"><span class="hand-teamBadge">赤</span></div>';
    }));
    for (const seat of await page.locator('.hand-playerInfoContainer').all()) {
      const box = (await seat.boundingBox())!;
      const avatar = (await seat.locator('.avatar-avatarContainer').boundingBox())!;
      const team = (await seat.locator('.hand-teamBadge').boundingBox())!;
      expect(box.height).toBeLessThanOrEqual(86);
      expect(avatar.width).toBe(height > 760 ? 56 : 48);
      expect(team.x + team.width).toBeLessThanOrEqual(avatar.x);
      expect(team.x).toBeGreaterThanOrEqual(box.x);
    }
  });
}

for (const width of [390, 1280]) {
  for (const preset of ['standard', 'xlarge']) {
    test(`対面のアゲ表示をプレイヤー領域内に収める ${preset} ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 720 });
      for (const theme of ['light', 'dark']) {
        const badge = '<div data-testid="top-declaration" class="hand-declarationBadge"><span class="hand-declarationLabel">アゲ:</span><span class="hand-declarationValue">ズッペ ♠ 7</span></div>';
        await page.setContent(fixture(11, preset)
          .replace(`<html data-font-size="${preset}">`, `<html data-font-size="${preset}" data-theme="${theme}">`)
          .replace('<div class="hand-playerInfo">', `<div class="hand-playerInfo">${badge}`));
        const info = (await page.locator('.hand-top .hand-playerInfo').boundingBox())!;
        const declaration = (await page.getByTestId('top-declaration').boundingBox())!;
        expect(declaration.y).toBeGreaterThanOrEqual(info.y);
        expect(declaration.y + declaration.height).toBeLessThanOrEqual(info.y + info.height);
      }
    });
  }
}

for (const [width, height] of [[1280, 720], [1440, 900], [2560, 900]]) {
  test(`スクロール後も得点と操作ボタンを画面内に保つ ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const theme of ['light', 'dark']) {
      const header = `<div class="info-gameInfoContainer">
        <div class="info-gameInfoContent"><div class="info-gameInfoScores">${['赤', '黒'].map(team => `<div class="info-gameInfoScore"><div class="info-gameInfoScoreContent"><span data-testid="score-team" class="info-gameInfoScoreTeam">${team}</span><span class="info-gameInfoScoreValue">0/5</span></div></div>`).join('')}</div></div>
        <div class="info-gameInfoActions">${['チャット', '対局ログ', 'チョンボ', 'オプション', '退出'].map(label => `<button class="info-leaveButton">${label}</button>`).join('')}</div>
      </div>`;
      await page.setContent(fixture(11, 'xlarge')
        .replace('<html data-font-size="xlarge">', `<html data-font-size="xlarge" data-theme="${theme}">`)
        .replace('<div class="table-gameTable">', `<div class="table-gameTable" style="min-height:calc(100vh + 240px)">${header}`));
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
      for (const item of await page.locator('[data-testid="score-team"], .info-gameInfoActions button').all()) {
        const rect = (await item.boundingBox())!;
        expect(rect.y).toBeGreaterThanOrEqual(8);
        expect(rect.y + rect.height).toBeLessThanOrEqual(height);
      }
    }
  });
}

for (const [width, height] of [[390, 844], [1280, 800]]) {
  test(`じゃんけんの暗い背景は画面全体を覆う ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.setContent(fixture(10, 'standard')
      .replace('<div class="table-gameTable">', `<div class="table-gameTable" style="min-height:calc(100vh + 100px)">
        <div class="info-gameInfoContainer"><div data-testid="dock" class="dock-container"></div></div>`)
      .replace('<div class="table-playerPositions">', '<div class="table-playerPositions"><div data-testid="janken" class="janken-overlay"></div>'));
    await page.evaluate(() => scrollTo(0, 10));
    const overlay = page.getByTestId('janken');
    // 席の範囲は得点の帯より下から始まるので、背景を席に合わせると途中で切れる。
    expect((await overlay.boundingBox())!.y).toBeGreaterThan(0);
    expect(await overlay.evaluate((el) => {
      const { position, top, left, width: w, height: h } = getComputedStyle(el, '::before');
      return [position, top, left, w, h];
    })).toEqual(['fixed', '0px', '0px', `${width}px`, `${height}px`]);

    const zIndex = (id: string) => page.getByTestId(id).evaluate((el) => Number(getComputedStyle(el).zIndex));
    expect(await zIndex('dock')).toBeLessThan(await zIndex('janken'));
  });
}

for (const width of [320, 390, 769, 1280, 1920]) {
  for (const preset of ['standard', 'xlarge']) {
    test(`取得した組は大きさと5列の配置を保って開く ${preset} ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const piles = Array.from({ length: 10 }, () => `<button class="taken-pile"><span class="taken-cards">${Array.from({ length: 4 }, (_, i) => `<span class="taken-slot" style="--slot-index:${i}"><span class="taken-flip"><span class="taken-flipFront"><span class="taken-cardCorner"><span class="taken-cardRank">10</span><span class="taken-cardSuit">♠</span></span></span></span></span>`).join('')}</span></button>`).join('');
      await page.setContent(fixture(5, preset).replace('<div class="hand-completedFields"></div>', `<div class="hand-completedFields"><div class="taken-completedFieldsPanel"><div class="taken-completedFieldsContainer">${piles}</div></div></div>`));
      const handBefore = await page.getByTestId('hand-card').first().boundingBox();
      const card = await page.locator('.taken-cardCorner').first().boundingBox();
      expect(card!.width).toBeGreaterThanOrEqual(width > 768 ? (preset === 'xlarge' ? 40 : 30) : 17);
      const rows = await page.locator('.taken-pile').evaluateAll(elements => new Set(elements.map(e => Math.round(e.getBoundingClientRect().y))).size);
      expect(rows).toBe(2);
      await page.locator('.taken-pile').evaluateAll(elements => elements.forEach(e => e.classList.add('taken-open')));
      expect(await page.getByTestId('hand-card').first().boundingBox()).toEqual(handBefore);
      const cards = await page.locator('.taken-slot').evaluateAll(elements => elements.map(e => {
        const r = e.getBoundingClientRect();
        return { left: r.left, right: r.right };
      }));
      expect(Math.min(...cards.map(c => c.left))).toBeGreaterThanOrEqual(0);
      expect(Math.max(...cards.map(c => c.right))).toBeLessThanOrEqual(width);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    });
  }
}

for (const width of [320, 390, 769, 1440, 1920]) {
  for (const preset of ['standard', 'xlarge']) {
    test(`待機画面のチーム名とプレイヤーが収まる ${preset} ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const theme of ['light', 'dark']) {
        for (const names of [['赤', '黒'], ['Red team with a long name', '長いチーム名を設定した場合の表示']]) {
          await page.setContent(`<html data-font-size="${preset}" data-theme="${theme}"><head><style>${styles}</style></head><body>
            <div class="lobby-container"><div class="lobby-panel"><div class="lobby-playerPositions">
              ${['top', 'left', 'right', 'bottom'].map(seat => `<div class="lobby-playerSeat lobby-${seat}"><div class="lobby-seatContent"><div style="grid-area:avatar;width:64px;height:64px">Player</div><div class="lobby-seatDetails"><span class="lobby-teamBadge">${names[0]}</span></div></div></div>`).join('')}
              <div class="lobby-center"></div></div>
              <div class="lobby-controls"><form class="lobby-teamNameForm"><h3 class="lobby-teamNamesTitle">チーム名</h3>
                <div class="lobby-teamNameFields">
                  <label class="lobby-teamNameField lobby-teamRedField"><span>赤</span><input value="${names[0]}"></label>
                  <label class="lobby-teamNameField lobby-teamBlackField"><span>黒</span><input value="${names[1]}"></label>
                </div><button class="lobby-teamNameSaveButton" disabled>保存</button></form><div class="lobby-actions"><button class="lobby-shuffleButton">シャッフル</button><button class="lobby-startButton">ゲーム開始</button></div></div></div>
            </div></body></html>`);
          const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
          const label = await box('.lobby-teamNamesTitle');
          const save = await box('.lobby-teamNameSaveButton');
          const red = await box('.lobby-teamRedField input');
          const black = await box('.lobby-teamBlackField input');
          const controls = await box('.lobby-controls');
          expect(red.y).toBeGreaterThanOrEqual(label.y + label.height);
          expect(red.y).toBeGreaterThanOrEqual(save.y + save.height);
          expect(black.y).toBe(red.y);
          expect(Math.abs(red.width - black.width)).toBeLessThan(1);
          expect(save.height).toBeGreaterThanOrEqual(36);
          expect(red.x + red.width).toBeLessThanOrEqual(black.x);
          for (const item of [label, save, red, black]) {
            expect(item.x).toBeGreaterThanOrEqual(controls.x);
            expect(item.x + item.width).toBeLessThanOrEqual(controls.x + controls.width);
          }
          const overflow = await page.evaluate(() => Array.from(document.querySelectorAll('body *')).flatMap(e => {
            const r = e.getBoundingClientRect();
            return r.right > innerWidth + 1 ? [{ className: e.className, x: r.x, width: r.width }] : [];
          }));
          expect(await page.evaluate(() => document.documentElement.scrollWidth), JSON.stringify(overflow)).toBe(width);
          const center = await box('.lobby-center');
          const left = await box('.lobby-left');
          const right = await box('.lobby-right');
          expect(center.x - left.x - left.width).toBeGreaterThanOrEqual(0);
          expect(center.x - left.x - left.width).toBeLessThanOrEqual(20);
          expect(right.x - center.x - center.width).toBeGreaterThanOrEqual(0);
          expect(right.x - center.x - center.width).toBeLessThanOrEqual(20);
        }
      }
    });
  }
}

for (const [width, height] of [[1920, 1080], [1440, 900], [1024, 768], [769, 700]]) {
  for (const preset of ['standard', 'xlarge']) {
    test(`左右のプレイヤーは場の近くに並ぶ ${preset} ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.setContent(fixture(11, preset));
      const mat = await page.locator('.field-fieldContainerOuter').boundingBox();
      const left = await page.locator('.hand-left').boundingBox();
      const right = await page.locator('.hand-right').boundingBox();
      expect(mat).not.toBeNull();
      expect(left).not.toBeNull();
      expect(right).not.toBeNull();
      const leftGap = mat!.x - (left!.x + left!.width);
      const rightGap = right!.x - (mat!.x + mat!.width);
      expect(leftGap).toBeGreaterThanOrEqual(0);
      expect(rightGap).toBeGreaterThanOrEqual(0);
      expect(leftGap).toBeLessThanOrEqual(36);
      expect(rightGap).toBeLessThanOrEqual(36);
    });
  }
}

for (const [width, height] of [[1920, 1080], [1440, 900], [1280, 720], [1024, 768], [769, 700], [768, 1024], [390, 844], [320, 568]]) {
  test(`特大の札が画面の横幅に収まる ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const count of [1, 2, 5, 10, 11]) {
      for (const selected of [-1, 0, count - 1]) {
        await page.setContent(fixture(count, 'xlarge', selected));
        const bounds = await page.getByTestId('hand-card').evaluateAll(elements => elements.map(e => {
          const rect = e.getBoundingClientRect();
          return { left: rect.left, right: rect.right, width: (e as HTMLElement).offsetWidth };
        }));
        expect(Math.min(...bounds.map(b => b.left))).toBeGreaterThanOrEqual(0);
        expect(Math.max(...bounds.map(b => b.right))).toBeLessThanOrEqual(width);
        expect(Math.min(...bounds.map(b => b.width))).toBeGreaterThanOrEqual(width >= 1440 ? 110 : width >= 1024 ? 95 : 50);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        const overlayOrigin = await page.getByTestId('overlay-anchor').evaluate(e => {
          const rect = e.getBoundingClientRect();
          return { x: rect.x, y: rect.y };
        });
        expect(overlayOrigin).toEqual({ x: 0, y: 0 });
      }
    }
  });

  test(`特大の場札は標準より大きく十字に並ぶ ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.setContent(fixture(11, 'standard'));
    const standard = await page.getByTestId('field-card').first().evaluate(e => e.getBoundingClientRect().width);
    await page.setContent(fixture(11, 'xlarge'));
    const cards = await page.getByTestId('field-card').evaluateAll(elements => elements.map(e => {
      const rect = e.getBoundingClientRect();
      return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width };
    }));
    expect(cards[0].width).toBeGreaterThan(standard);
    expect(cards[0].width).toBeGreaterThanOrEqual(width >= 1440 ? 90 : width >= 769 ? 75 : 55);
    const [left, top, right, bottom] = cards;
    expect((left.left + left.right) / 2).toBeLessThan((top.left + top.right) / 2);
    expect((top.left + top.right) / 2).toBeLessThan((right.left + right.right) / 2);
    expect((top.top + top.bottom) / 2).toBeLessThan((left.top + left.bottom) / 2);
    expect((left.top + left.bottom) / 2).toBeLessThan((bottom.top + bottom.bottom) / 2);
    expect(Math.abs(top.left - bottom.left)).toBeLessThan(1);
    expect(Math.abs(left.top - right.top)).toBeLessThan(1);
  });
}

// 狭いときは得点のゲージが先に縮み、チーム名と取った組数は読める幅のまま残る。
for (const { lang, unit, exit, reach } of [
  { lang: 'ja', unit: '組', exit: '終了', reach: 'リーチ' },
  { lang: 'en', unit: 'tricks', exit: 'Exit tutorial', reach: 'Reach' },
]) {
  for (const { preset, width, minName } of [
    { preset: 'standard', width: 320, minName: 90 },
    { preset: 'standard', width: 390, minName: 130 },
    { preset: 'standard', width: 820, minName: 139 },
    { preset: 'xlarge', width: 390, minName: 80 },
    { preset: 'xlarge', width: 1280, minName: 139 },
  ]) {
    test(`得点の欄はチーム名を残し、取った組数とボタンを重ねない ${lang} ${preset} ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 780 });
      const teams = ['Red', 'Black'];
      await page.setContent(`<html lang="${lang}" data-font-size="${preset}"><head><style>${styles}</style></head><body>
        <div class="info-gameInfoContainer info-withCenter"><div class="info-gameInfoContent">
          <div class="info-gameInfoScores">${teams.map(team => `<div class="info-gameInfoScore"><div class="info-gameInfoScoreContent">
            <span data-testid="name" class="info-gameInfoScoreTeam">${team}</span>
            <div class="info-gameInfoMeterAndValue"><div data-testid="meter" class="info-gameInfoMeter"><span data-testid="status" class="info-gameInfoScoreStatus">${reach}</span></div>
            <span data-testid="value" class="info-gameInfoScoreValue">9<span>/10</span></span></div></div></div>`).join('')}</div>
          <div data-testid="tally" class="tally-tally">${teams.map(team => `<div class="tally-team"><span class="tally-name">${team}</span><span class="tally-count">0</span><span class="tally-unit">${unit}</span></div>`).join('')}</div>
        </div>
        <div class="info-gameInfoCenter"></div>
        <div class="info-gameInfoActions"><div class="tutorial-tutorialActions"><a data-testid="exit" class="tutorial-tutorialButton">${exit}</a></div></div></div>
      </body></html>`);
      const box = async (id: string) => (await page.getByTestId(id).first().boundingBox())!;
      const [name, meter, status, value, tally, exitButton] = await Promise.all(
        ['name', 'meter', 'status', 'value', 'tally', 'exit'].map(box),
      );
      expect(name.width).toBeGreaterThanOrEqual(minName);
      expect(status.width).toBeLessThanOrEqual(meter.width + 1);
      expect(value.x + value.width).toBeLessThanOrEqual(tally.x);
      expect(tally.x + tally.width).toBeLessThanOrEqual(exitButton.x);
      expect(exitButton.x + exitButton.width).toBeLessThanOrEqual(width);
    });
  }
}
