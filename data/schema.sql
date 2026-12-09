PRAGMA foreign_keys = ON;
CREATE TABLE genres (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1))
);
CREATE TABLE questions (
  id INTEGER PRIMARY KEY,
  genre_id INTEGER NOT NULL REFERENCES genres(id),
  type TEXT NOT NULL DEFAULT 'choice',
  prompt TEXT NOT NULL,
  answer_json TEXT NOT NULL CHECK(json_valid(answer_json)),
  explanation TEXT,
  difficulty INTEGER NOT NULL DEFAULT 1 CHECK(difficulty BETWEEN 1 AND 5),
  media_path TEXT,
  time_limit_seconds INTEGER NOT NULL DEFAULT 30 CHECK(typeof(time_limit_seconds) = 'integer' AND time_limit_seconds >= 0),
  correct_points INTEGER NOT NULL DEFAULT 2 CHECK(typeof(correct_points) = 'integer' AND correct_points >= 0),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1))
);
CREATE TABLE choices (
  id INTEGER PRIMARY KEY,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  display_order INTEGER NOT NULL,
  is_correct INTEGER NOT NULL CHECK(is_correct IN (0,1)),
  UNIQUE(question_id, display_order)
);
CREATE INDEX questions_pool ON questions(genre_id, type, enabled);
