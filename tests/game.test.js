import test from 'node:test';
import assert from 'node:assert/strict';
import { makeDraft, validatePlayers, exchange, seatsFor } from '../js/player.js';
import { newState, createSession, discard, finishSession } from '../js/state.js';
import { adjustPoints, recordGoal } from '../js/game.js';
import { createVault } from '../js/crypto.js';
import { RULES } from '../js/config.js';
import {
  beginAiDraw, beginQuiz, collectPaper, selectQuestion, startQuestionClock, submitAnswer
} from '../js/quiz.js';

for (const n of [3, 4, 5, 6])
  test(n + '人の座席とカラーを一意に割り当てる', () => {
    const draft = makeDraft(n);
    validatePlayers(draft);
    assert.equal(seatsFor(n).length, n);
    exchange(draft, 1, 'seat', draft.at(-1).seat);
    exchange(draft, 1, 'color', draft.at(-1).color);
    validatePlayers(draft);
    assert.equal(draft.at(-1).color, 'blue');
  });
test('無効な設定を拒否する', () => {
  for (const [key, value] of [
    ['name', '　'],
    ['name', 'あ'.repeat(21)],
    ['id', 2],
    ['color', 'green'],
    ['seat', 'missing']
  ]) {
    const draft = makeDraft(4);
    draft[0][key] = value;
    assert.throws(() => validatePlayers(draft));
  }
  assert.throws(() => validatePlayers([]));
});
test('上下限で連打しても値を保ち、到達者だけが一度ゴールできる', async () => {
  const s = await createSession(makeDraft(3));
  const p = s.players[0];
  assert.equal(p.points, 0);
  adjustPoints(s, 1, -RULES.pointStep);
  assert.equal(p.points, 0);
  assert.equal(recordGoal(s, 1), false);
  assert.deepEqual(s.finishOrder, []);
  for (let i = 0; i < 100; i++) adjustPoints(s, 1, RULES.pointStep);
  assert.equal(p.points, 124);
  recordGoal(s, 1);
  recordGoal(s, 1);
  assert.deepEqual(s.finishOrder, [1]);
  adjustPoints(s, 1, -2);
  assert.equal(p.points, 124);
  assert.equal(beginQuiz(s, 1), false);
});
test('クイズの二重開始・二重回答を防止し、回答履歴を一度だけ記録する', async () => {
  const s = await createSession(makeDraft(3));
  assert.ok(beginQuiz(s, 2));
  assert.equal(beginQuiz(s, 3), false);
  adjustPoints(s, 2, 2);
  assert.equal(s.players[1].points, 0);
  Object.assign(s.quiz, {
    question: {
      id: 1,
      type: 'choice',
      correctPoints: 2,
      answer: { index: 1 },
      choices: [{ position: 0 }, { position: 1 }]
    }
  });
  s.screen = 'question';
  assert.equal(submitAnswer(s, 4), false);
  assert.ok(submitAnswer(s, 1));
  assert.equal(submitAnswer(s, 0), false);
  assert.deepEqual(s.history, [
    { playerId: 2, questionId: 1, value: 1, correct: true, timedOut: false, awarded: 2 }
  ]);
  assert.equal(s.players[1].points, 2);
});
test('過去問は本人の出題時だけ1枚使い、正解を残して誤答を1つだけ無効にする', async () => {
  const s = await createSession(makeDraft(3));
  const player = s.players[1];
  const draw = { candidates: [{ id: 7 }], genres: [{}], index: 0 };
  const question = {
    id: 7, type: 'choice', correctPoints: 2, answer: { index: 1 },
    choices: [0, 1, 2, 3].map((position) => ({ position }))
  };
  const repo = { question: () => question };
  for (let i = 0; i < 3; i++) assert.ok(collectPaper(s, 2));
  assert.equal(player.pastPapers, 3);
  beginQuiz(s, 1);
  selectQuestion(s, draw, repo);
  assert.equal(s.quiz.removedChoice, undefined);
  assert.equal(player.pastPapers, 3);
  for (const [index, wrong] of [0, 2, 3].entries()) {
    s.screen = 'board';
    beginQuiz(s, 2);
    assert.equal(collectPaper(s, 2), false);
    assert.throws(() => selectQuestion(s, draw, { question() { throw Error('offline'); } }));
    assert.equal(player.pastPapers, 3 - index);
    selectQuestion(s, draw, repo, () => (index + 0.5) / 3);
    assert.equal(s.quiz.removedChoice, wrong);
    assert.equal(submitAnswer(s, wrong), false);
    assert.ok(submitAnswer(s, 1));
    assert.equal(player.pastPapers, 2 - index);
  }
  assert.equal(player.points, 6);
  assert.equal(question.choices.length, 4);
});
test('AIの抽選は1/2で分岐し、免除は本人の次のQだけに適用する', async () => {
  const s = await createSession(makeDraft(3));
  const player = s.players[0];
  collectPaper(s, 1);
  assert.ok(beginAiDraw(s, 1, () => 0.499999));
  assert.equal(s.screen, 'ai-draw');
  assert.equal(player.exempt, true);
  assert.equal(beginAiDraw(s, 2), false);
  assert.equal(beginQuiz(s, 1), false);
  s.screen = 'board';
  assert.equal(beginAiDraw(s, 1), false);
  assert.ok(beginAiDraw(s, 2, () => 0.5));
  assert.equal(s.players[1].exempt, false);
  s.screen = 'board';
  beginQuiz(s, 2);
  assert.equal(s.screen, 'roulette');
  assert.equal(player.exempt, true);
  s.screen = 'board';
  beginQuiz(s, 1);
  assert.equal(s.screen, 'feedback');
  assert.equal(player.exempt, false);
  assert.equal(player.pastPapers, 1);
  assert.equal(player.points, 0);
  assert.equal(s.used.size, 0);
  assert.equal(s.history.length, 0);
  s.screen = 'board';
  beginQuiz(s, 1);
  assert.equal(s.screen, 'roulette');
  s.screen = 'board';
  player.finished = true;
  assert.equal(beginAiDraw(s, 1), false);
  assert.equal(collectPaper(s, 1), false);
});
test('AES-GCMは同名でも異なるIVを使い、鍵破棄・暗号化失敗を扱う', async () => {
  const vault = await createVault();
  const a = await vault.seal('テスト名');
  const b = await vault.seal('テスト名');
  assert.notDeepEqual(a.iv, b.iv);
  assert.equal(await vault.open(a), 'テスト名');
  const other = await createVault();
  await assert.rejects(other.open(a), /secure/);
  vault.dispose();
  await assert.rejects(vault.seal('テスト名'), /secure/);
  await assert.rejects(createVault({}), /secure/);
});
test('全員のゴール順を確定し、結果を閉じると名前・鍵・履歴を破棄する', async () => {
  const s = await createSession(makeDraft(3));
  const first = s.players[0].secret;
  for (const id of [2, 3, 1]) {
    adjustPoints(s, id, 124);
    assert.equal(recordGoal(s, id), id === 1);
  }
  await finishSession(s);
  assert.deepEqual(
    s.results.map((p) => p.id),
    [2, 3, 1]
  );
  assert.equal(s.vault, null);
  assert.equal(
    first.bytes.every((byte) => byte === 0),
    true
  );
  const rows = s.results;
  discard(s);
  assert.ok(rows.every((p) => p.name === ''));
  assert.deepEqual(s, newState());
});
test('Answers and timeouts share one deadline and one capped award', async () => {
  const s = await createSession(makeDraft(3));
  const player = s.players[0];
  player.points = 123;
  function ask(seconds) {
    s.screen = 'question';
    s.quiz = {
      playerId: player.id,
      question: {
        id: 42,
        timeLimitSeconds: seconds,
        correctPoints: 8,
        type: 'choice',
        answer: { index: 1 },
        choices: [{ position: 0 }, { position: 1 }]
      }
    };
    startQuestionClock(s.quiz, 1000);
  }
  ask(3);
  assert.ok(submitAnswer(s, 1, 3999));
  assert.equal(s.quiz.awarded, 1);
  assert.equal(player.points, 124);
  assert.equal(submitAnswer(s, null, 4000), false);
  player.points = 0;
  ask(3);
  assert.ok(submitAnswer(s, 1, 4000));
  assert.equal(s.quiz.timedOut, true);
  assert.equal(s.history.at(-1).value, null);
  assert.equal(player.points, 0);
  ask(0);
  assert.ok(submitAnswer(s, 0, 1000000));
  assert.equal(s.quiz.timedOut, false);
  assert.equal(player.points, 0);
  ask(0);
  assert.ok(submitAnswer(s, 1, 1000000));
  assert.equal(player.points, 8);
});
