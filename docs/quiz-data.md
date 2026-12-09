# クイズデータの追加と編集

編集元は [sample.json](../data/sample.json)、スキーマは [schema.sql](../data/schema.sql)、アプリが読むファイルは [quiz.sqlite](../data/quiz.sqlite) です。付属データは一般常識・大学生活・数学・科学・歴史・英語・雑学の各3問です。

## SQLiteの構造

| テーブル | 主な列 |
| --- | --- |
| `genres` | `id` 主キー、`name` 固有名、`color` 6桁の16進カラー、`enabled` |
| `questions` | `id` 主キー、`genre_id` 外部キー、`type`、`prompt`、`answer_json`、`explanation`、`difficulty` 1〜5、`enabled`、`media_path`、`time_limit_seconds`、`correct_points` |
| `choices` | `id` 主キー、`question_id` 外部キー、`content`、`display_order`、`is_correct` |

1ジャンルに複数の問題、1問に複数の選択肢が属します。同一問題内の選択肢順序は一意です。ビルド時には外部キー制約とJSONの妥当性を検査します。選択式では正解の配列位置から `choices.is_correct` を生成するため、正解は編集元の1か所で指定できます。

## 制限時間と正解点をSQLで設定する

[quiz-rules.sql](../data/quiz-rules.sql) は、問題を登録したあとで毎回実行されます。全問に適用する初期値は30秒・2点です。個別に変える場合は、ファイルの末尾に次のように追記します。

```sql
UPDATE questions
SET time_limit_seconds = 45, correct_points = 4
WHERE id = 7;
```

どちらの値も0以上の整数です。制限時間を0にすると時間無制限、正解点を0にすると加点なしになります。`npm run db:build` でDBを再構築し、再読み込みすると反映されます。GitHub Pagesのビルドでも同じSQLを適用します。時間切れ・不正解の得点は0です。

## 選択式の問題を追加する

1. `data/sample.json` の `questions` 配列に新しいオブジェクトを追加します。既存と重複しない数値IDと、存在するジャンルのIDを選びます。選択肢は2〜4件、`answer.index` は0始まりです。
2. 問題文や解説を直すときは同じIDの項目を編集します。出題を止めるときはその問題またはジャンルに `"enabled": 0` を設定します。新しいジャンルは `genres` 配列に `id`、`name`、`color` を追加します。
3. プロジェクトのルートで次のコマンドを実行します。SQLiteファイルは入力の検証・トランザクションの完了後に出力されます。

```sh
npm install
npm run db:build
npm test
```

追加例の正解は2番目の「120」です。

```json
{
  "id": 22,
  "genre": 3,
  "type": "choice",
  "prompt": "How many minutes are in two hours?",
  "choices": ["60", "120", "180", "240"],
  "answer": { "index": 1 },
  "explanation": "Two hours contain 2 × 60 minutes.",
  "difficulty": 1,
  "enabled": 1
}
```

4. 開いているゲームを終了して再読み込みします。公開する際は編集元と再生成したDBを一緒にコミットします。GitHub Actionsでも公開用DBを再構築します。

## 将来の問題形式

`answer_json` は形式固有のオブジェクトを保持できます。例えば数値式では値と許容誤差、記述式では許容する文字列の配列、複数選択式では正解位置の配列を格納できます。画像は `media` をDBの `media_path` に格納できます。初期版は `choice` だけを抽選し、ほかの形式は表示・判定を実装してから有効にします。

公開した正解・解説を含め、クイズデータは閲覧者が取得できます。個人情報、秘密鍵、非公開の試験問題は登録しないでください。
