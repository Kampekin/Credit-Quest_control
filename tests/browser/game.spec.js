import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import initSqlJs from 'sql.js';
const base = './';
async function setup(page, count = 4) {
  await page.goto(base);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: String(count), exact: true }).click();
}
async function board(page, count) {
  await setup(page, count);
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await expect(page.locator('.player-panel')).toHaveCount(count);
}
async function expectCenteredOnCard(dialog, slot) {
  await expect.poll(async () => {
    const card = await slot.locator('.player-panel').boundingBox();
    const box = await dialog.boundingBox();
    return Math.max(
      Math.abs(box.x + box.width / 2 - card.x - card.width / 2),
      Math.abs(box.y + box.height / 2 - card.y - card.height / 2),
      box.width - card.width,
      box.height - card.height
    );
  }).toBeLessThan(1);
}
async function drag(page, button, dx, dy) {
  const box = await button.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}
async function trackFullscreen(page) {
  await page.addInitScript(() => {
    let current = null;
    window.fullscreenCalls = [];
    Object.defineProperty(document, 'fullscreenElement', { get: () => current });
    Object.defineProperty(Element.prototype, 'requestFullscreen', {
      value() {
        current = this;
        window.fullscreenCalls.push('enter ' + this.tagName);
        return Promise.resolve();
      }
    });
    Object.defineProperty(document, 'exitFullscreen', {
      value() {
        current = null;
        window.fullscreenCalls.push('exit');
        return Promise.resolve();
      }
    });
  });
}
test('タイトルの表示、人数と座席の交換、名前の検証', async ({ page }) => {
  await page.goto(base);
  await expect(page.locator('.hero img')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Credit Quest.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'New game' })).toHaveCSS('background-color', 'rgb(81, 115, 182)');
  await expect(page.getByRole('button', { name: /how to play/i })).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText(/3–6 players|pts to finish/);
  await setup(page, 5);
  await page.locator('[data-id="3"]').selectOption('4');
  await expect(page.locator('[data-name="4"]')).toHaveValue('Player 3');
  await page.locator('[data-seat="1"]').selectOption('bottom-2');
  await expect(page.locator('[data-seat="5"]')).toHaveValue('top-0');
  await page.locator('[data-name="1"]').fill('  ');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.getByRole('alert')).toContainText('name');
  await page.locator('[data-name="1"]').fill('<b>あお</b>');
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('[data-player="1"] .player-name')).toHaveText('<b>あお</b>');
  await expect(page.locator('[data-player="1"]')).toHaveClass(/near/);
});
test('上下のパネルからマウスでスワイプし、中断・キャンセル・二重回答・ゲーム復帰を確認', async ({
  page
}) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await board(page, 4);
  for (const id of [1, 4]) {
    const panel = page.locator('[data-player="' + id + '"]');
    await panel.locator('.plus').click();
    const knob = panel.locator('.q-knob');
    const box = await knob.boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2,
      dir = id === 1 ? -1 : 1;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dir * 12, y);
    await page.mouse.up();
    await expect(page.locator('.game-board')).toBeVisible();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dir * 22, y);
    await knob.dispatchEvent('pointercancel', { pointerId: 1 });
    await page.mouse.up();
    await expect(page.locator('.game-board')).toBeVisible();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dir * 85, y, { steps: 5 });
    await page.mouse.up();
    await expect(page.locator('.quiz-person')).toContainText('PLAYER ' + id);
    await page.getByRole('button', { name: 'Show question' }).click();
    await page
      .locator('[data-answer]')
      .first()
      .evaluate((btn) => {
        btn.click();
        btn.click();
      });
    await expect(page.locator('.explanation')).toContainText('Correct answer');
    const earned = await page.locator('.earned').allTextContents();
    await page.getByRole('button', { name: 'Back to board' }).click();
    await expect(panel.locator('.gauge')).toHaveAttribute(
      'aria-valuenow',
      String(2 + (parseInt(earned[0]) || 0))
    );
  }
  expect(errors).toEqual([]);
});
test('DBの読み込み失敗後にRetryし、キーボードでクイズへ進める', async ({ page }) => {
  await board(page, 3);
  await page.route('**/data/quiz.sqlite', (route) => route.fulfill({ status: 503, body: '' }));
  const q = page.locator('.q-knob').last();
  await q.focus();
  await page.keyboard.press('Space');
  await expect(page.locator('.quiz-card')).toContainText('Could not load');
  await page.unroute('**/data/quiz.sqlite');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('button', { name: 'Show question' })).toBeEnabled();
});
test('空のデータベースからボードに安全に戻る', async ({ page }) => {
  const SQL = await initSqlJs(),
    db = new SQL.Database();
  db.run(await readFile(new URL('../../data/schema.sql', import.meta.url), 'utf8'));
  await page.route('**/data/quiz.sqlite', (route) => route.fulfill({ body: Buffer.from(db.export()) }));
  await board(page, 3);
  await page.locator('.q-knob').last().press('Enter');
  await expect(page.locator('.quiz-card')).toContainText('No questions available');
  await page.getByRole('button', { name: 'Back to board' }).click();
  await expect(page.locator('.game-board')).toBeVisible();
  db.close();
});
test('ゴール順位を表示して名前を破棄し、リロード後はタイトルになる', async ({ page }) => {
  await trackFullscreen(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useQuestion(page, 0, 7);
  await setup(page, 3);
  await page.locator('[data-name="2"]').fill('テスト用の名前');
  await page.getByRole('button', { name: 'Start game' }).click();
  const winner = page.locator('[data-player="2"]');
  await page.evaluate(() => { Math.random = () => 0.25; });
  await winner.locator('.ai-knob').press('Enter');
  await page.locator('[data-act="return"]').click();
  await winner.locator('.paper-knob').press('Enter');
  await winner.locator('.paper-knob').press('Enter');
  await winner.locator('.q-knob').press('Enter');
  await expect(page.locator('.earned')).toHaveText('+7 pts');
  await page.locator('[data-act="return"]').click();
  await expect(winner.locator('.gauge')).toHaveAttribute('aria-valuenow', '7');
  await winner.locator('.q-knob').press('Enter');
  await page.locator('[data-act="question"]').click();
  await page.getByRole('button', { name: 'A Library' }).click();
  await page.locator('[data-act="return"]').click();
  for (const id of [2, 1, 3]) {
    await expect(page.locator('.results')).toHaveCount(0);
    const panel = page.locator('[data-player="' + id + '"]');
    await expect(panel.locator('.goal-button')).toBeHidden();
    await panel.locator('.plus').evaluate((btn) => {
      for (let i = 0; i < 65; i++) btn.click();
    });
    await expect(panel.locator('.plus')).toBeDisabled();
    await panel.locator('.goal-button').click();
    if (id !== 3) {
      await expect(panel.locator('.minus')).toBeDisabled();
      await expect(panel.locator('.q-knob')).toBeDisabled();
      await expect(panel.locator('.paper-knob')).toBeDisabled();
      await expect(panel.locator('.ai-knob')).toBeDisabled();
    }
  }
  const first = page.locator('.rank-list li').first();
  await expect(first).toContainText('テスト用の名前');
  await expect(first.locator('.event-totals b')).toHaveText(['1', '2']);
  await expect(first.locator('.event-totals > span:last-child')).toHaveText(['1 used', '1 used']);
  await expect(page.locator('.score-series path')).toHaveCount(3);
  await expect(page.locator('.score-tick').last()).toHaveText('181');
  const key = page.locator('[data-series="2"]');
  await key.click();
  await expect(key).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.score-series.dimmed')).toHaveCount(2);
  await key.click();
  await expect(page.locator('.score-series.dimmed')).toHaveCount(0);
  for (const [width, height] of [[820, 1180], [390, 844], [1180, 820]]) {
    await page.setViewportSize({ width, height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  expect(await page.evaluate(() => window.fullscreenCalls)).toEqual(['enter HTML', 'exit']);
  await page.getByRole('button', { name: 'Home' }).click();
  await expect(page.locator('body')).not.toContainText('テスト用の名前');
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await board(page, 4);
  await page.reload();
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
});
test('3〜6人の横画面と向き変更で横溢れ・パネルの重なりを防ぐ', async ({ page }) => {
  for (const n of [3, 4, 5, 6]) {
    await board(page, n);
    for (const [width, height] of [
      [1180, 820],
      [820, 1180],
      [1366, 1024],
      [1024, 1366],
      [1024, 768],
      [844, 390],
      [390, 844]
    ]) {
      await page.setViewportSize({ width, height });
      const labelColors = await page
        .locator('.panel-band .player-number,.panel-band .player-name')
        .evaluateAll((labels) => [...new Set(labels.map((label) => getComputedStyle(label).color))]);
      expect(labelColors).toEqual(['rgb(255, 255, 255)']);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (width > height)
        expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1)).toBe(
          true
        );
      const boxes = await page.locator('.player-panel').evaluateAll((nodes) =>
        nodes.map((n) => {
          const { x, y, right, bottom } = n.getBoundingClientRect();
          return { x, y, right, bottom };
        })
      );
      for (let i = 0; i < n; i++)
        for (let j = 0; j < i; j++) {
          const a = boxes[i],
            b = boxes[j];
          expect(
            a.right <= b.x + 1 || b.right <= a.x + 1 || a.bottom <= b.y + 1 || b.bottom <= a.y + 1
          ).toBe(true);
        }
    }
  }
});
test('Web Cryptoの失敗時は再設定が可能', async ({ page }) => {
  await trackFullscreen(page);
  await page.addInitScript(() =>
    Object.defineProperty(crypto.subtle, 'generateKey', {
      value: () => Promise.reject(new Error('unsupported'))
    })
  );
  await setup(page, 4);
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.getByRole('alert')).toContainText('secure connection');
  await expect(page.locator('[data-name="1"]')).toBeEditable();
  expect(await page.evaluate(() => window.fullscreenCalls)).toEqual(['enter HTML', 'exit']);
});

test('WASMファイルの読込エラーからRetryで復帰する', async ({ page }) => {
  await board(page, 3);
  await page.route('**/sql-wasm.wasm', (route) => route.fulfill({ status: 503, body: '' }));
  await page.locator('.q-knob').last().press('Enter');
  await expect(page.locator('.quiz-card')).toContainText('Could not load');
  await page.unroute('**/sql-wasm.wasm');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByRole('button', { name: 'Show question' })).toBeEnabled();
});

test.describe('タブレットのタッチ操作', () => {
  test.use({ hasTouch: true, viewport: { width: 1180, height: 820 } });
  test('6人の卓で奥側からタッチスワイプし、名前を含むリクエストを送らない', async ({
    page,
    context,
    browserName
  }) => {
    test.skip(browserName !== 'chromium', 'This touch injection uses Chrome DevTools Protocol.');
    const requests = [];
    page.on('request', (request) => requests.push([decodeURI(request.url()), request.postData()]));
    await setup(page, 6);
    const name = 'CQ-privacy-test';
    await page.locator('[data-name="1"]').fill(name);
    await page.getByRole('button', { name: 'Start game' }).tap();
    const slot = page.locator('[data-player="1"]');
    await slot.locator('.plus').tap();
    await expect(slot.locator('.gauge')).toHaveAttribute('aria-valuenow', '2');
    const input = await context.newCDPSession(page);
    await slot.locator('.paper-knob').press('Enter');
    const count = slot.locator('.paper-count');
    const badge = await count.boundingBox();
    await input.send('Input.dispatchTouchEvent', {
      type: 'touchStart', touchPoints: [{ x: badge.x + badge.width / 2, y: badge.y + badge.height / 2 }]
    });
    await expect(page.locator('#count-dialog')).toBeVisible();
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('#count-dialog')).toBeVisible();
    await expect(count).toHaveText('1');
    await page.getByRole('button', { name: 'Remove 1' }).tap();
    await expect(count).toHaveText('0');
    const box = await slot.locator('.q-knob').boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await input.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 80, y }] });
    await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.getByRole('button', { name: 'Show question' })).toBeEnabled();
    await expect(page.locator('.quiz-person')).toContainText(name);
    expect(JSON.stringify(requests)).not.toContain(name);
    expect(requests.every(([url]) => url.startsWith('http://127.0.0.1:4173/'))).toBe(true);
  });
});
async function useQuestion(page, seconds, reward) {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.run(await readFile(new URL('../../data/schema.sql', import.meta.url), 'utf8'));
  db.run("INSERT INTO genres VALUES (1, 'Campus Life', '#448866', 1)");
  db.run(
    `INSERT INTO questions(id,genre_id,prompt,answer_json,time_limit_seconds,correct_points)
    VALUES (1,1,'Pick the library.','{"index":0}',?,?)`,
    [seconds, reward]
  );
  db.run("INSERT INTO choices VALUES(1,1,'Library',0,1),(2,1,'Lab',1,0),(3,1,'Dorm',2,0),(4,1,'Gym',3,0)");
  const bytes = Buffer.from(db.export());
  db.close();
  await page.route('**/data/quiz.sqlite', (route) => route.fulfill({ body: bytes }));
}
test('過去問の数字は長押しでのみ調整し、キャンセルと移動では変化しない', async ({ page }) => {
  await board(page, 4);
  await page.clock.install();
  const slot = page.locator('[data-player="1"]');
  const count = slot.locator('.paper-count');
  const dialog = page.locator('#count-dialog');
  await slot.locator('.paper-knob').press('Enter');
  await slot.locator('.paper-knob').press('Enter');
  await expect(count).toHaveText('2');
  await count.click();
  await page.clock.fastForward(700);
  await expect(dialog).toBeHidden();
  await count.hover();
  await page.mouse.down();
  await page.mouse.move(20, 20);
  await page.clock.fastForward(700);
  await page.mouse.up();
  await expect(dialog).toBeHidden();
  for (const action of ['Cancel', 'Remove 1']) {
    await count.hover();
    await page.mouse.down();
    await page.clock.fastForward(650);
    await expect(dialog).toBeVisible();
    await page.mouse.up();
    await expect(dialog).toHaveClass(/reverse/);
    await expectCenteredOnCard(dialog, slot);
    await expect(dialog).toContainText('Player 1 · Past papers');
    await expect(dialog).toContainText('2 → 1');
    await expect(count).toHaveText('2');
    await dialog.getByRole('button', { name: action }).click();
    await expect(dialog).toBeHidden();
  }
  await expect(count).toHaveText('1');
  await expect(slot.locator('.ai-count')).toHaveText('0');
  await expect(page.locator('[data-player="2"] .paper-count')).toHaveText('0');
});
test('6人の卓で画面を回転しても残数の確認は本人のカード中央に収まる', async ({ page }) => {
  await board(page, 6);
  const slot = page.locator('[data-player="6"]');
  await slot.locator('.paper-knob').press('Enter');
  await slot.locator('.paper-count').press('Enter');
  const dialog = page.locator('#count-dialog');
  await expect(dialog).toBeVisible();
  await expectCenteredOnCard(dialog, slot);
  for (const viewport of [
    { width: 820, height: 1180 },
    { width: 568, height: 320 },
    { width: 390, height: 844 }
  ]) {
    await page.setViewportSize(viewport);
    await expectCenteredOnCard(dialog, slot);
    await expect(dialog).toBeInViewport({ ratio: 1 });
  }
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(slot.locator('.paper-count')).toHaveText('1');
});
test('AI抽選後は5秒で復帰し、最後の免除を減らすと通常のQに戻る', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useQuestion(page, 30, 2);
  await board(page, 4);
  await page.clock.install();
  const slot = page.locator('[data-player="3"]');
  const count = slot.locator('.ai-count');
  await page.evaluate(() => { Math.random = () => 0.25; });
  await slot.locator('.paper-knob').press('Enter');
  await slot.locator('.ai-knob').press('Enter');
  await expect(page.locator('.return-count')).toHaveText('5s');
  await page.clock.fastForward(4000);
  await expect(page.locator('.return-count')).toHaveText('1s');
  await page.clock.fastForward(1000);
  await expect(count).toHaveText('1');
  await expect(slot.locator('.skip-label')).toBeVisible();
  await count.hover();
  await page.mouse.down();
  await page.clock.fastForward(650);
  await page.mouse.up();
  const dialog = page.getByRole('dialog', { name: 'Player 3 · AI exemptions' });
  await expect(dialog).not.toHaveClass(/reverse/);
  await expectCenteredOnCard(dialog, slot);
  await dialog.getByRole('button', { name: 'Remove 1' }).click();
  await expect(count).toHaveText('0');
  await expect(slot.locator('.skip-label')).toHaveCount(0);
  await expect(slot.locator('.paper-count')).toHaveText('1');
  await slot.locator('.q-knob').press('Enter');
  await page.getByRole('button', { name: 'Show question' }).click();
  await expect(page.locator('[data-answer]')).toHaveCount(3);
});
test('過去問は座席に合わせて縦スワイプで貯め、Qの出題で1枚ずつ使う', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useQuestion(page, 0, 2);
  await board(page, 6);
  const panel = page.locator('[data-player="1"]');
  const paper = panel.locator('.paper-knob');
  const count = panel.locator('.paper-count');
  await paper.click();
  await drag(page, paper, 0, 85);
  await drag(page, paper, -80, -4);
  await expect(count).toHaveText('0');
  await drag(page, paper, 0, -90);
  await expect(count).toHaveText('1');
  await page.locator('[data-act="orient"]').click();
  await expect(panel.locator('.reverse')).toHaveCount(0);
  await drag(page, paper, 0, 90);
  await expect(count).toHaveText('2');
  await expect(page.locator('[data-player="2"] .paper-count')).toHaveText('0');
  for (const n of [2, 1, 0]) {
    await panel.locator('.q-knob').press('Enter');
    await page.getByRole('button', { name: 'Show question' }).click();
    await expect(page.locator('[data-answer]')).toHaveCount(n ? 3 : 4);
    await expect(page.locator('.removed-choice')).toHaveCount(n ? 1 : 0);
    if (n) await expect(page.locator('.removed-choice')).toContainText('1 option removed');
    await page.getByRole('button', { name: 'A Library' }).click();
    await expect(page.getByRole('heading', { name: 'Correct!' })).toBeVisible();
    await expect(page.locator('.retake-prompt')).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to board' }).click();
    await expect(count).toHaveText(String(Math.max(0, n - 1)));
  }
  await expect(panel.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '6');
});
test('過去問とAI免除の獲得演出は本人の残数だけに表示する', async ({ page }) => {
  await board(page, 4);
  const far = page.locator('[data-player="1"]');
  const near = page.locator('[data-player="3"]');
  await drag(page, far.locator('.paper-knob'), 0, -90);
  const animated = () => page.locator('.event-gain').evaluateAll((badges) =>
    badges.filter((b) => b.getAnimations().length).map((b) => b.closest('.seat-slot').dataset.player)
  );
  expect(await animated()).toEqual(['1']);
  await expect(far.locator('.paper-count + .event-gain')).toHaveText('+1');
  await expect(far.locator('.paper-count')).toHaveText('1');
  const arrows = () => far.locator('.paper-knob').evaluate((button) =>
    getComputedStyle(button, '::after').opacity
  );
  await expect.poll(arrows).toBe('0');
  await expect.poll(arrows).toBe('1');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => { Math.random = () => 0.25; });
  await near.locator('.ai-knob').press('Enter');
  await expect(page.locator('.ai-mark')).toHaveCSS('background-image', 'none');
  await expect(page.locator('.quiz-stage')).toHaveCSS('background-image', 'none');
  await page.locator('[data-act="return"]').click();
  await expect(near.locator('.ai-count + .event-gain')).toHaveCSS('opacity', '1');
  await expect(near.locator('.ai-count + .event-gain')).toHaveCSS('transform', 'none');
  await expect(near.locator('.ai-count')).toHaveCSS('transform', 'none');
  expect(await animated()).toEqual(['3']);
  await expect(near.locator('.ai-count + .event-gain')).toHaveCSS('opacity', '0');
  await page.evaluate(() => { Math.random = () => 0.75; });
  await near.locator('.ai-knob').press('Enter');
  await page.locator('[data-act="return"]').click();
  await expect(near.locator('.ai-count')).toHaveText('1');
  expect(await animated()).toEqual([]);
  await far.locator('.q-knob').press('Enter');
  await expect(page.locator('.reel-window')).toBeVisible();
  await expect(page.locator('.quiz-stage')).toHaveCSS('background-image', 'none');
  const shading = await page.locator('.reel-window').evaluate((el) =>
    ['::before', '::after'].map((part) => getComputedStyle(el, part).backgroundImage)
  );
  expect(shading).toEqual(['none', 'none']);
});
test('AI免除でも毎回ジャンルを抽選して自動で正解点を加算し、落選時はRetakeZoneへ案内する', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useQuestion(page, 30, 5);
  await board(page, 4);
  const near = page.locator('[data-player="3"]');
  const far = page.locator('[data-player="1"]');
  await near.locator('.paper-knob').press('Space');
  await page.evaluate(() => { Math.random = () => 0.25; });
  for (const count of [1, 2]) {
    await drag(page, near.locator('.ai-knob'), 0, 100);
    await expect(page.locator('.ai-draw')).toBeVisible();
    await expect(page.locator('.ai-draw')).not.toContainText('50%');
    await expect(page.getByRole('heading', { name: 'Test exemption' })).toBeVisible();
    await page.getByRole('button', { name: 'Back to board' }).click();
    await expect(near.locator('.ai-count')).toHaveText(String(count));
    await expect(near.locator('.ai-knob')).toBeEnabled();
  }
  await expect(near.locator('.skip-label')).toBeVisible();
  await expect(far.locator('.ai-count')).toHaveText('0');
  await expect(far.locator('.skip-label')).toHaveCount(0);
  await page.evaluate(() => { Math.random = () => 0.75; });
  await drag(page, far.locator('.ai-knob'), 0, -100);
  await expect(page.locator('.quiz-card.reverse .retake-prompt')).toContainText('Go to RetakeZone');
  await page.getByRole('button', { name: 'Back to board' }).click();
  await expect(page.locator('.game-board')).toHaveJSProperty('inert', false);
  for (const remaining of [1, 0]) {
    await drag(page, near.locator('.q-knob'), 85, 0);
    await expect(page.locator('.reel-window.settled')).toContainText('Campus Life');
    await expect(page.locator('[data-act="question"]')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Correct!' })).toBeVisible();
    await expect(page.locator('.judgment')).toHaveText('AI');
    await expect(page.locator('.explanation')).toContainText('Pick the library.');
    await expect(page.locator('.earned')).toHaveText('+5 pts');
    await expect(page.locator('.quiz-score strong')).toHaveText(remaining ? '0 → 5 pts' : '5 → 10 pts');
    await expect(page.locator('[data-answer], .countdown, .retake-prompt')).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to board' }).click();
    await expect(near.locator('.ai-count')).toHaveText(String(remaining));
    await expect(near.locator('.skip-label')).toHaveCount(remaining);
  }
  await expect(near.locator('.paper-count')).toHaveText('1');
  await expect(near.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '10');
  await expect(far.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await expect(near.locator('.ai-knob')).toBeEnabled();
  await near.locator('.q-knob').press('Enter');
  await page.getByRole('button', { name: 'Show question' }).click();
  await expect(page.locator('[data-answer]')).toHaveCount(3);
});
test('抽選データの取得に失敗してもAI免除を保持し、再試行で一度だけ加点する', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useQuestion(page, 30, 9);
  await page.route('**/data/quiz.sqlite', (route) => route.fulfill({ status: 503 }), { times: 1 });
  await board(page, 3);
  const panel = page.locator('[data-player="2"]');
  await page.evaluate(() => { Math.random = () => 0.25; });
  await panel.locator('.ai-knob').press('Enter');
  await page.getByRole('button', { name: 'Back to board' }).click();
  await panel.locator('.q-knob').press('Enter');
  await expect(page.getByRole('heading', { name: 'Quiz unavailable' })).toBeVisible();
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.locator('.earned')).toHaveText('+9 pts');
  await page.getByRole('button', { name: 'Back to board' }).click();
  await expect(panel.locator('.ai-count')).toHaveText('0');
  await expect(panel.locator('.gauge')).toHaveAttribute('aria-valuenow', '9');
});
test('SQL reward updates the score once and animates the returning gauge', async ({ page }) => {
  await useQuestion(page, 45, 7);
  await board(page, 4);
  const panel = page.locator('[data-player="4"]');
  await panel.locator('.q-knob').press('Enter');
  await page.getByRole('button', { name: 'Show question' }).click();
  await expect(page.locator('.quiz-stats')).toContainText('+7 pts');
  await expect(page.locator('.countdown')).toContainText(/4[45]/);
  await page.getByRole('button', { name: 'A Library' }).evaluate((b) => {
    b.click();
    b.click();
  });
  await expect(page.locator('.earned')).toHaveText('+7 pts');
  await expect(page.locator('.quiz-score strong')).toHaveText('0 → 7 pts');
  await page.getByRole('button', { name: 'Back to board' }).click();
  await expect(panel.locator('.gauge')).toHaveAttribute('aria-valuenow', '7');
  const arc = panel.locator('.gauge-fill path');
  await expect
    .poll(() => arc.evaluate((el) => el.getAnimations().some((a) => a.playState === 'running')))
    .toBe(true);
  await panel.locator('.plus').click();
  await expect(panel.locator('.gauge')).toHaveAttribute('aria-valuenow', '9');
  await expect
    .poll(() => arc.evaluate((el) => Number.parseFloat(getComputedStyle(el).strokeDashoffset)))
    .toBeCloseTo(100 * (1 - 9 / 124), 2);
  await expect(panel.locator('.gauge-value strong')).toHaveText('9');
});
test('The full-viewport quiz expires and returns without points', async ({ page }) => {
  // Also cover browsers and embedded views that decline native fullscreen.
  await page.addInitScript(() =>
    Object.defineProperty(Element.prototype, 'requestFullscreen', {
      value: () => Promise.reject(new Error('unavailable'))
    })
  );
  await useQuestion(page, 1, 9);
  await board(page, 6);
  await page.locator('[data-player="1"] .q-knob').press('Enter');
  await page.getByRole('button', { name: 'Show question' }).click();
  expect(
    await page.locator('.quiz-card').evaluate((el) => {
      const box = el.getBoundingClientRect();
      return Math.abs(box.height - innerHeight) < 1 && Math.abs(box.width - innerWidth) < 1;
    })
  ).toBe(true);
  await expect(page.getByRole('heading', { name: 'Time’s up' })).toBeVisible();
  await expect(page.locator('.retake-prompt')).toContainText('Go to RetakeZone');
  await page.getByRole('button', { name: 'Back to board' }).click();
  await expect(page.locator('[data-player="1"] .gauge')).toHaveAttribute('aria-valuenow', '0');
});
test('Fullscreen starts with a valid game and persists across a quiz until confirmed stop', async ({
  page
}) => {
  await trackFullscreen(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useQuestion(page, 0, 2);
  await setup(page, 3);
  const name = page.locator('[data-name="1"]');
  const start = page.getByRole('button', { name: 'Start game' });
  await name.fill('');
  await start.click();
  await expect(page.getByRole('alert')).toContainText('name');
  expect(await page.evaluate(() => window.fullscreenCalls)).toEqual([]);
  await name.fill('Player 1');
  await start.click();
  await expect(page.locator('.game-board')).toBeVisible();
  expect(await page.evaluate(() => window.fullscreenCalls)).toEqual(['enter HTML']);
  await page.locator('.q-knob').last().press('Enter');
  await page.getByRole('button', { name: 'Show question' }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);
  await expect(page.locator('.time-track')).toHaveCount(0);
  await page.getByRole('button', { name: 'B Lab' }).click();
  await expect(page.getByRole('heading', { name: 'Incorrect' })).toBeVisible();
  await expect(page.locator('.retake-prompt')).toContainText('Go to RetakeZone');
  await expect(page.locator('.submitted-answer')).toContainText('Lab');
  await expect(page.locator('.explanation h2')).toHaveText('Library');
  await page.getByRole('button', { name: 'Back to board' }).click();
  await page.getByRole('button', { name: 'End game' }).click();
  await page.getByRole('button', { name: 'Keep playing' }).click();
  expect(await page.evaluate(() => window.fullscreenCalls)).toEqual(['enter HTML']);
  await page.getByRole('button', { name: 'End game' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'End game' }).click();
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
  expect(await page.evaluate(() => window.fullscreenCalls)).toEqual(['enter HTML', 'exit']);
});

test('Quiz controls fit both iPad orientations and the countdown bar tracks the SQL time limit', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await useQuestion(page, 12, 4);
  await board(page, 6);
  await page.locator('.q-knob').last().press('Enter');
  await page.clock.install();
  await page.getByRole('button', { name: 'Show question' }).click();
  for (const [width, height] of [
    [1180, 820],
    [820, 1180],
    [390, 844],
    [844, 390]
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('heading', { name: 'Pick the library.' })).toBeInViewport({ ratio: 1 });
    for (const answer of await page.locator('.answers button').all()) {
      await expect(answer).toBeInViewport({ ratio: 1 });
    }
  }
  await page.clock.fastForward(8000);
  await expect(page.locator('.countdown')).toHaveClass(/last-seconds/);
  const ratio = await page
    .locator('.time-track i')
    .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
  expect(ratio).toBeGreaterThan(0);
  expect(ratio).toBeLessThan(0.5);
});
test('半円ゲージの下に左から−2と＋2、イベントの下にQを配置する', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await board(page, 6);
  const panel = page.locator('.near .player-panel').first();
  const gauge = panel.getByRole('progressbar');
  const plus = panel.locator('.plus');
  const minus = panel.locator('.minus');
  await expect(minus).toBeDisabled();
  await plus.evaluate((button) => {
    for (let i = 0; i < 31; i++) button.click();
  });
  await expect(gauge).toHaveAttribute('aria-valuenow', '62');
  await expect(gauge.locator('path')).toHaveCSS('stroke-dashoffset', '50px');
  await minus.click();
  await expect(gauge).toHaveAttribute('aria-valuenow', '60');
  await plus.evaluate((button) => {
    for (let i = 0; i < 32; i++) button.click();
  });
  await expect(plus).toBeDisabled();
  await expect(plus).toHaveCSS('background-color', 'rgb(213, 169, 150)');
  await expect(minus).toHaveCSS('background-color', 'rgb(150, 196, 213)');
  await expect(page.locator('.game-board')).toHaveCSS('background-color', 'rgb(235, 235, 235)');
  for (const [width, height] of [[1180, 820], [820, 1180], [680, 680], [844, 390], [390, 844]]) {
    await page.setViewportSize({ width, height });
    const arc = await gauge.boundingBox();
    const add = await plus.boundingBox();
    const subtract = await minus.boundingBox();
    const finish = await panel.locator('.goal-button').boundingBox();
    const controls = await panel.locator('.panel-controls').boundingBox();
    const swipe = await panel.locator('.swipe-track').boundingBox();
    expect(arc.width / arc.height).toBeCloseTo(2, 2);
    expect(add.y).toBeGreaterThan(arc.y + arc.height);
    expect(subtract.y).toBeCloseTo(add.y);
    expect(add.x).toBeGreaterThan(subtract.x + subtract.width);
    expect(finish.y).toBeGreaterThan(add.y + add.height);
    const paper = await panel.locator('.paper-knob').boundingBox();
    const ai = await panel.locator('.ai-knob').boundingBox();
    const count = await panel.locator('.paper-count').boundingBox();
    const aiCount = await panel.locator('.ai-count').boundingBox();
    expect(ai.x).toBeGreaterThan(paper.x + paper.width);
    expect(count.y).toBeGreaterThan(paper.y + paper.height);
    expect(aiCount.y).toBeCloseTo(count.y, 0);
    expect(swipe.y).toBeGreaterThan(count.y + count.height);
    expect(swipe.y + swipe.height).toBeLessThanOrEqual(controls.y + controls.height);
  }
});

test('iPad Air touch targets fit in both orientations', async ({ page }) => {
  await board(page, 6);
  for (const [width, height] of [
    [1180, 820],
    [820, 1180],
    [1366, 1024],
    [1024, 1366]
  ]) {
    await page.setViewportSize({ width, height });
    const tools = await page.locator('.board-tools').boundingBox();
    expect(Math.abs(tools.y + tools.height / 2 - height / 2)).toBeLessThan(2);
    const buttons = await page
      .locator('.point-controls button,.panel-controls button,.board-tools button')
      .evaluateAll((nodes) =>
        nodes.map((el) => {
          const r = el.getBoundingClientRect();
          return { width: r.width, height: r.height, x: r.x, y: r.y };
        })
      );
    for (const b of buttons) {
      expect(b.width).toBeGreaterThanOrEqual(43.9);
      expect(b.height).toBeGreaterThanOrEqual(43.9);
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(width + 1);
      expect(b.y + b.height).toBeLessThanOrEqual(height + 1);
    }
  }
});

test('Orientation follows the setup preview, board toggle, swipe and quiz', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setup(page, 4);
  const orient = page.getByRole('button', { name: 'Face near side' });
  await expect(orient).toHaveText('');
  await expect(orient.locator('svg')).toBeVisible();
  await orient.click();
  await expect(page.locator('.preview-seat.reverse')).toHaveCount(0);
  await page.getByRole('button', { name: 'Start game', exact: true }).click();
  await expect(orient).toHaveAttribute('aria-pressed', 'true');
  await expect(orient).toHaveText('');
  await expect(page.locator('.player-panel.reverse')).toHaveCount(0);
  const panel = page.locator('[data-player="1"]');
  await panel.locator('.plus').click();
  await orient.click();
  await expect(page.locator('.player-panel.reverse')).toHaveCount(2);
  await orient.click();
  await expect(panel.locator('.gauge')).toHaveAttribute('aria-valuenow', '2');
  const q = await panel.locator('.q-knob').boundingBox();
  const x = q.x + q.width / 2,
    y = q.y + q.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 85, y, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole('button', { name: 'Show question' })).toBeEnabled();
  await expect(page.locator('.quiz-card')).not.toHaveClass(/reverse/);
});

test('Ending a game can be cancelled or confirmed from the board center', async ({ page }) => {
  await board(page, 4);
  const boardEnd = page.locator('.board-tools').getByRole('button', { name: 'End game' });
  const dialog = page.getByRole('dialog', { name: 'End this game?' });
  await expect(boardEnd).toHaveText('');
  await expect(boardEnd.locator('svg')).toBeVisible();
  await page.locator('[data-player="2"] .plus').click();
  await boardEnd.click();
  await dialog.getByRole('button', { name: 'Keep playing' }).click();
  await expect(page.locator('[data-player="2"] .gauge')).toHaveAttribute('aria-valuenow', '2');
  await boardEnd.click();
  await dialog.getByRole('button', { name: 'End game' }).click();
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('[data-player="2"] .gauge')).toHaveAttribute('aria-valuenow', '0');
});

test('1人がFinishしてから途中終了すると全員の結果を表示する', async ({ page }) => {
  await trackFullscreen(page);
  await board(page, 3);
  const winner = page.locator('[data-player="2"]');
  const stop = page.locator('.board-tools .stop-game');
  const dialog = page.getByRole('dialog');
  await winner.locator('.plus').evaluate((button) => {
    for (let i = 0; i < 62; i++) button.click();
  });
  await stop.click();
  await expect(dialog).toContainText('Players and scores will be cleared.');
  await dialog.getByRole('button', { name: 'Keep playing' }).click();
  await winner.locator('.goal-button').click();
  await stop.click();
  await expect(dialog).toContainText('Results will include all players.');
  await dialog.getByRole('button', { name: 'Keep playing' }).click();
  await expect(page.locator('.results')).toHaveCount(0);
  await page.locator('[data-player="3"] .plus').click();
  await page.locator('[data-player="3"] .paper-knob').press('Enter');
  await stop.click();
  await dialog.getByRole('button', { name: 'End game' }).click();
  await expect(page.locator('.rank-player b')).toHaveText(['#1', 'DNF', 'DNF']);
  await expect(page.locator('.rank-player i')).toHaveText(['P2', 'P3', 'P1']);
  await expect(page.locator('.rank-list strong')).toHaveText(['124 pts', '2 pts', '0 pts']);
  await expect(page.locator('.rank-list li').nth(1).locator('.event-totals b')).toHaveText(['0', '1']);
  await expect(page.locator('.score-series path')).toHaveCount(3);
  await expect(page.locator('[data-line="1"] path')).toHaveAttribute('d', /H100$/);
  expect(await page.evaluate(() => window.fullscreenCalls)).toEqual(['enter HTML', 'exit']);
  await page.getByRole('button', { name: 'Home' }).click();
  await expect(page.getByRole('button', { name: 'New game' })).toBeVisible();
});
async function checkReturnFlip(page, player, mark, seat) {
  const frame = page.locator('.flip-frame');
  const result = await frame.evaluate((node) => {
    const panel = node.querySelector('.player-panel');
    const back = node.querySelector('.flip-back');
    const [resize] = node.getAnimations();
    const animations = [resize, ...back.getAnimations(), ...panel.getAnimations()];
    const duration = resize.effect.getTiming().duration;
    const seek = (fraction) => {
      for (const animation of animations) {
        animation.pause();
        animation.currentTime = duration * fraction;
      }
      return node.getBoundingClientRect().toJSON();
    };
    const start = seek(0);
    const end = seek(0.6);
    const label = back.querySelector('b').textContent;
    const number = panel.querySelector('.player-number').textContent;
    seek(0.84);
    const turning = getComputedStyle(panel).transform;
    for (const animation of animations) animation.finish();
    return { start, end, label, number, turning };
  });
  expect(result.number).toContain('PLAYER ' + player);
  expect(result.label).toBe(mark);
  expect(result.turning).toMatch(/^matrix3d/);
  expect(result.start.width).toBeCloseTo(page.viewportSize().width, 0);
  expect(result.start.height).toBeCloseTo(page.viewportSize().height, 0);
  for (const key of ['x', 'y', 'width', 'height']) expect(result.end[key]).toBeCloseTo(seat[key], 0);
  await expect(frame).toHaveCount(0);
  await expect(page.locator('.game-board')).toHaveJSProperty('inert', false);
}

test('AI抽選の往復で本人のカードが裏返り、復帰後に免除が増える', async ({ page }) => {
  await board(page, 4);
  await page.evaluate(() => { Math.random = () => 0.25; });
  const panel = page.locator('[data-player="3"] .player-panel');
  const seat = await panel.boundingBox();
  await drag(page, panel.locator('.ai-knob'), 0, 90);
  await expect(page.locator('.flip-frame .flip-back > b')).toHaveText('AI');
  await expect(page.locator('.flip-frame .player-number')).toContainText('PLAYER 3');
  await expect(page.locator('.ai-draw')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Test exemption' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to board' }).click();
  await checkReturnFlip(page, 3, 'AI', seat);
  await expect(panel.locator('.ai-count')).toHaveText('1');
  await expect(panel.locator('.ai-count + .event-gain')).toHaveCSS('opacity', '1');
  await panel.locator('.q-knob').press('Enter');
  await expect(page.getByRole('heading', { name: 'Category draw' })).toBeVisible();
  await expect(page.locator('.reel-window.settled')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Correct!' })).toBeVisible();
  await expect(page.locator('.earned')).toHaveText('+2 pts');
  await page.getByRole('button', { name: 'Back to board' }).click();
  await checkReturnFlip(page, 3, 'Q', seat);
  await expect(panel.locator('.ai-count')).toHaveText('0');
  await expect(panel.locator('.gauge')).toHaveAttribute('aria-valuenow', '2');
  await expect(panel.locator('.score-gain')).toHaveText('+2');
});

test('The selected card flips in place, then the back expands to the viewport', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await useQuestion(page, 0, 7);
  await board(page, 4);
  const panel = page.locator('[data-player="1"] .player-panel');
  const source = await panel.boundingBox();
  await panel.locator('.q-knob').press('Enter');
  const frames = await page.locator('.flip-frame').evaluate((frame) => {
    const front = frame.querySelector('.player-panel');
    const back = frame.querySelector('.flip-back');
    const [turn] = front.getAnimations();
    const [reveal] = back.getAnimations();
    const [expand] = frame.getAnimations();
    turn.pause();
    reveal.pause();
    expand.pause();
    turn.currentTime = 220;
    reveal.currentTime = 220;
    expand.currentTime = 220;
    const first = frame.getBoundingClientRect().toJSON();
    const midTurn = getComputedStyle(front).transform;
    const hiddenBack = getComputedStyle(back).opacity;
    turn.currentTime = 260;
    reveal.currentTime = 520;
    expand.currentTime = 800;
    const middle = frame.getBoundingClientRect().toJSON();
    expand.currentTime = 1000;
    const last = frame.getBoundingClientRect().toJSON();
    const player = frame.querySelector('.player-number').textContent;
    turn.finish();
    reveal.finish();
    expand.finish();
    return { first, middle, last, midTurn, hiddenBack, player, width: innerWidth, height: innerHeight };
  });
  expect(frames.player).toContain('PLAYER 1');
  expect(frames.midTurn).toMatch(/^matrix3d/);
  expect(frames.hiddenBack).toBe('0');
  expect(frames.first.width).toBeCloseTo(source.width, 0);
  expect(frames.first.x).toBeCloseTo(source.x, 0);
  expect(frames.middle.width).toBeGreaterThan(frames.first.width);
  expect(frames.last.width).toBeCloseTo(frames.width, 0);
  expect(frames.last.height).toBeCloseTo(frames.height, 0);
  await expect(page.getByRole('button', { name: 'Show question' })).toBeEnabled();
  await expect(page.locator('.quiz-card')).toHaveClass(/reverse/);
  await page.getByRole('button', { name: 'Show question' }).click();
  await page.getByRole('button', { name: 'A Library' }).click();
  await page.getByRole('button', { name: 'Back to board' }).click();
  await checkReturnFlip(page, 1, 'Q', source);
  await expect(panel).toHaveClass(/reverse/);
  await expect(panel.locator('.gauge')).toHaveAttribute('aria-valuenow', '7');
});

test('Results return after five seconds and the reward is applied once', async ({ page }) => {
  await useQuestion(page, 0, 7);
  await board(page, 4);
  const panel = page.locator('[data-player="4"]');
  await panel.locator('.plus').evaluate((button) => {
    for (let i = 0; i < 60; i++) button.click();
  });
  await panel.locator('.q-knob').press('Enter');
  await page.getByRole('button', { name: 'Show question' }).click();
  await page.clock.install();
  await page.getByRole('button', { name: 'A Library' }).click();
  await expect(page.locator('.return-count')).toHaveText('5s');
  await expect(page.locator('.quiz-score strong')).toHaveText('120 → 124 pts');
  await page.clock.fastForward(4000);
  await expect(page.locator('.return-count')).toHaveText('1s');
  await page.clock.fastForward(1000);
  await expect(page.locator('.flip-frame .flip-back > b')).toHaveText('Q');
  await expect(panel.locator('.gauge')).toHaveAttribute('aria-valuenow', '124');
  await expect(panel.locator('.score-gain')).toHaveText('+4');
  const total = panel.locator('.gauge-value strong');
  await expect(total).toHaveText(/12[1-3]/);
  await expect(total).toHaveText('124');
  await expect(panel.locator('.goal-button')).toBeEnabled();
  await expect(page.locator('[data-player="3"] .gauge-value strong')).toHaveText('0');
});
