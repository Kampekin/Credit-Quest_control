import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import initSqlJs from 'sql.js';
import { QuizRepository, openDatabase } from '../js/database.js';
import { drawGenres, selectQuestion, formats } from '../js/quiz.js';
import { newState } from '../js/state.js';
import { reelRows } from '../js/roulette.js';
const SQL = await initSqlJs();
const bytes = await readFile(new URL('../data/quiz.sqlite', import.meta.url));
const sample = JSON.parse(await readFile(new URL('../data/sample.json', import.meta.url), 'utf8'));
const schema = await readFile(new URL('../data/schema.sql', import.meta.url), 'utf8');
function repo() {
  return new QuizRepository(new SQL.Database(bytes));
}
test('実DBの全問題を1周重複なしで出題し、次の周回で直前の問題を避ける', () => {
  const repository = repo(),
    s = newState();
  const pool = repository.pool();
  const enabledGenres = new Set(sample.genres.filter((g) => g.enabled !== 0).map((g) => g.id));
  const expected = sample.questions.filter(
    (q) => q.enabled !== 0 && enabledGenres.has(q.genre) && Object.hasOwn(formats, q.type)
  );
  assert.deepEqual(new Set(pool.map((q) => q.id)), new Set(expected.map((q) => q.id)));
  if (!pool.length) {
    repository.db.close();
    return;
  }
  const seen = new Set();
  s.quiz = {};
  for (const _ of pool) {
    s.screen = 'roulette';
    const draw = drawGenres(pool, s.used);
    selectQuestion(s, draw, repository);
    const q = s.quiz.question;
    assert.ok(!seen.has(q.id));
    seen.add(q.id);
    assert.ok(q.choices.length >= 2 && q.choices.length <= 4);
    assert.equal(formats.choice.correctText(q), q.choices[q.answer.index].content);
    assert.equal(draw.recycled, false);
  }
  const last = s.quiz.question.id;
  const next = drawGenres(pool, s.used, last);
  assert.equal(next.recycled, true);
  s.screen = 'roulette';
  selectQuestion(s, next, repository);
  if (pool.length > 1) assert.notEqual(s.quiz.question.id, last);
  assert.equal(s.used.size, 1);
  repository.db.close();
});
test('無効ジャンル、無効問題、未対応形式を除外し、空の出題プールを扱う', () => {
  const repository = new QuizRepository(new SQL.Database());
  repository.db.run(schema);
  repository.db.run(`INSERT INTO genres VALUES (1,'A','#ffffff',1),(2,'B','#ffffff',0);
    INSERT INTO questions(id,genre_id,type,prompt,answer_json,enabled) VALUES
    (19,1,'choice','A','{}',1),(20,1,'text','B','{}',1),(21,1,'choice','C','{}',0),(22,2,'choice','D','{}',1)`);
  assert.deepEqual(
    repository.pool().map((q) => q.id),
    [19]
  );
  const single = drawGenres(repository.pool(), new Set([19]), 19);
  assert.equal(single.candidates[0].id, 19);
  repository.db.run('UPDATE questions SET enabled=0');
  assert.throws(() => drawGenres(repository.pool(), new Set()), /No questions/);
  repository.db.close();
});
test('SQLiteロード失敗・HTTPエラー・破損したファイルを利用者向けに通知する', async () => {
  await assert.rejects(
    openDatabase(async () => {
      throw Error();
    }),
    /Could not load/
  );
  const load = async () => SQL;
  await assert.rejects(
    openDatabase(load, async () => ({ ok: false })),
    /Could not load/
  );
  await assert.rejects(
    openDatabase(load, async () => new Response('bad')),
    /Could not load/
  );
});
test('The selected category lands in the center of the reel', () => {
  const all = sample.genres;
  for (let count = 1; count <= all.length; count++) {
    const genres = all.slice(0, count);
    for (let i = 0; i < count; i++) {
      const { rows, stop } = reelRows(genres, i);
      assert.equal(rows[stop], genres[i]);
      assert.equal(rows[stop + 1], genres[(i + 1) % count]);
    }
  }
});
test('Per-question SQL settings, including zero, reach the game', () => {
  const repository = repo();
  const [first] = repository.pool();
  repository.db.run('UPDATE questions SET time_limit_seconds=0, correct_points=7 WHERE id=?', [first.id]);
  const q = repository.question(first.id);
  assert.equal(q.timeLimitSeconds, 0);
  assert.equal(q.correctPoints, 7);
  assert.throws(() => repository.db.run('UPDATE questions SET time_limit_seconds=-1'));
  assert.throws(() => repository.db.run('UPDATE questions SET correct_points=1.5'));
  repository.db.close();
});
