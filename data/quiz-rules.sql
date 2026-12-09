-- Rules applied after inserting the questions. Time is in seconds; 0 is untimed.
UPDATE questions SET time_limit_seconds = 30, correct_points = 2;

-- To override a question, add a statement below. For example:
-- UPDATE questions SET time_limit_seconds = 45, correct_points = 4 WHERE id = 7;
