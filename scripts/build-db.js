import { readFile, writeFile } from 'node:fs/promises';
import initSqlJs from 'sql.js';
const data = new URL('../data/', import.meta.url);
const SQL = await initSqlJs();
const db = new SQL.Database();
try {
  db.run(await readFile(new URL('schema.sql', data), 'utf8'));
  db.run('BEGIN');
  const { genres, questions } = JSON.parse(await readFile(new URL('sample.json', data), 'utf8'));
  for (const g of genres) {
    if (!/^#[\da-f]{6}$/i.test(g.color)) throw new Error('Invalid category color.');
    db.run('INSERT INTO genres VALUES(?,?,?,?)', [g.id, g.name, g.color, g.enabled ?? 1]);
  }
  for (const q of questions) {
    if (!q.prompt?.trim()) throw new Error('Missing question text for ID ' + q.id);
    if (
      q.type === 'choice' &&
      (!Array.isArray(q.choices) ||
        q.choices.length < 2 ||
        q.choices.length > 4 ||
        !Number.isInteger(q.answer?.index) ||
        q.answer.index < 0 ||
        q.answer.index >= q.choices.length ||
        q.choices.some((c) => typeof c !== 'string' || !c.trim()))
    ) {
      throw new Error('Invalid choices or answer for ID ' + q.id);
    }
    db.run(
      'INSERT INTO questions(id,genre_id,type,prompt,answer_json,explanation,difficulty,media_path,enabled) VALUES(?,?,?,?,?,?,?,?,?)',
      [
        q.id,
        q.genre,
        q.type,
        q.prompt,
        JSON.stringify(q.answer),
        q.explanation ?? null,
        q.difficulty ?? 1,
        q.media ?? null,
        q.enabled ?? 1
      ]
    );
    (q.choices ?? []).forEach((content, index) =>
      db.run('INSERT INTO choices(question_id,content,display_order,is_correct) VALUES(?,?,?,?)', [
        q.id,
        content,
        index,
        Number(q.answer.index === index)
      ])
    );
  }
  db.run(await readFile(new URL('quiz-rules.sql', data), 'utf8'));
  db.run('COMMIT');
  await writeFile(new URL('quiz.sqlite', data), db.export());
  console.log('Built ' + genres.length + ' categories and ' + questions.length + ' questions.');
} finally {
  db.close();
}
