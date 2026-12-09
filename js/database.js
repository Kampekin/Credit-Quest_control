import { formats } from './quiz.js';

const base = new URL('../assets/vendor/', import.meta.url);
let pending;
let engine;
function loadEngine() {
  engine ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('sql-wasm.js', base);
    script.onload = async () => {
      try {
        resolve(await globalThis.initSqlJs({ locateFile: (file) => new URL(file, base).href }));
      } catch (error) {
        script.remove();
        reject(error);
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Could not load SQLite.'));
    };
    document.head.append(script);
  }).catch((error) => {
    // Reload the factory too, as sql.js caches a rejected initialization promise.
    engine = undefined;
    throw error;
  });
  return engine;
}
export async function openDatabase(load = loadEngine, request = fetch) {
  try {
    const SQL = await load();
    const response = await request(new URL('../data/quiz.sqlite', import.meta.url));
    if (!response.ok) throw new Error();
    const db = new SQL.Database(new Uint8Array(await response.arrayBuffer()));
    const repository = new QuizRepository(db);
    try {
      repository.pool();
    } catch (error) {
      db.close();
      throw error;
    }
    return repository;
  } catch {
    throw new Error('Could not load the quiz data. Check your connection and try again.');
  }
}
export function database() {
  pending ??= openDatabase().catch((error) => {
    pending = undefined;
    throw error;
  });
  return pending;
}
export class QuizRepository {
  constructor(db) {
    this.db = db;
    // Older quiz databases used untimed questions with no reward.
    const columns = this.rows('PRAGMA table_info(questions)').map((column) => column.name);
    this.timeColumn = columns.includes('time_limit_seconds') ? 'time_limit_seconds' : '0';
    this.rewardColumn = columns.includes('correct_points') ? 'correct_points' : '0';
  }
  rows(sql, params = []) {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const result = [];
      while (stmt.step()) result.push(stmt.getAsObject());
      return result;
    } finally {
      stmt.free();
    }
  }
  pool() {
    return this.rows(
      `SELECT q.id, q.type, g.id AS genreId, g.name, g.color FROM questions q
      JOIN genres g ON g.id=q.genre_id WHERE q.enabled=1 AND g.enabled=1 ORDER BY g.id,q.id`
    ).filter((row) => Object.hasOwn(formats, row.type));
  }
  question(id) {
    const [question] = this.rows(
      `SELECT id, type, prompt, explanation, answer_json, ${this.timeColumn} AS timeLimitSeconds,
        ${this.rewardColumn} AS correctPoints FROM questions WHERE id=? AND enabled=1`,
      [id]
    );
    if (!question) throw new Error('This question is unavailable.');
    question.answer = JSON.parse(question.answer_json);
    question.choices = this.rows(
      'SELECT content, display_order AS position FROM choices WHERE question_id=? ORDER BY display_order',
      [id]
    );
    return question;
  }
}
