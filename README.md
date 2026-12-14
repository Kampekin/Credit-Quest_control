# Credit Quest

大学生活をテーマにした3〜6人用ボードゲームの進行アプリです。タブレットを囲み、各自の席からポイントを操作し、クイズに答えて124 ptsのゴールを目指します。

## ローカルで遊ぶ

Node.js 22以降を用意し、このフォルダーで実行します。

```sh
npm install
npm start
```

ブラウザーで [ローカルのCredit Quest](http://127.0.0.1:3000/) を開きます。起動済みのターミナルではCtrl+Cで停止できます。別のポートを使う場合は環境変数 `PORT` を指定します。

1. 「New game」で人数、名前、番号、カラー、座席を設定し、プレビューを確認します。
2. 「Start game」を押すと、対応ブラウザーではゲーム盤が全画面で開きます。半円ゲージの下にある左の−2、右の＋2で得点を記録します。
3. 「Events」で、各自の席から見て矢印の方向へつまみをスワイプします。マウスのドラッグや、つまみにフォーカスしてEnter・スペースでも操作できます。
   - **書類を下へ**動かすと過去問が1枚増えます。
   - **AIを下へ**動かすと、テスト免除か再履修が当たります。過去問と免除は複数貯められ、各つまみの下に残数が表示されます。
   - **Qを右へ**動かすとジャンルを抽選します。AI免除があれば1回分使い、抽選した問題の正解点を自動で獲得します。過去問は残ります。免除がなければ「Show question」で出題し、過去問があれば1枚使って誤答を1つ除きます。
   - 過去問・AI免除の残数を0.6秒長押しすると、プレイヤーカード中央で「Remove 1」（1つ減らす）か「Cancel」（取り消し）を選べます。
4. 不正解・時間切れ・AI抽選での再履修の場合は、案内に従って駒を「RetakeZone」に移動します。AI抽選・クイズの結果表示から5秒でゲーム盤に戻ります。「Back to board」で早めに戻ることもできます。
5. 124 ptsに達した人が「Finish」を押します。全員がゴールすると順位、得点の推移、AIと過去問の集計を表示します。グラフ上のプレイヤー番号を押すとその人の線を強調でき、もう一度押すと元に戻ります。

設定画面とゲーム盤中央の回転矢印で、全員のパネルとクイズを手前向きに切り替えられます。

ゲーム盤中央の停止アイコンから途中終了できます。1人でも「Finish」を押していれば全員の結果を表示し、未完走者は「DNF」として得点順に並びます。誰もゴールしていない場合は、名前と得点を破棄してタイトルに戻ります。

## 採用技術

HTML、CSS、Vanilla JavaScriptのESモジュールで画面表示とルールを分け、ブラウザーだけでゲームを進行できます。SQLiteは同梱したsql.jsのWebAssembly版で読み込みます。Node.jsは静的配信、データ構築、テストに使用します。UIと収録問題は英語です。書体には同梱のGoogle Sansを使用します。

ゲーム中の名前はセッション固有のAES-GCM鍵で暗号化し、表示時にメモリ上で復号します。名前・鍵・ゲーム状態は保存されません。再読み込みするとタイトルに戻ります。

## ファイル構成

| 場所 | 内容 |
| --- | --- |
| `index.html`, `css/styles.css` | エントリーポイントとレスポンシブ表示 |
| `js/` | 状態管理、暗号、得点、座席、クイズ、ルーレット、SQLite、UI |
| `assets/` | Figma素材、アイコン、フォント、sql.jsのJS・WASM、ライセンス |
| `data/` | SQLiteファイル、構築SQL、編集可能なサンプル問題 |
| `scripts/` | データベース構築、依存アセットの同期、公開ファイルの生成 |
| `server.js`, `package.json`, `package-lock.json` | ローカルサーバー、コマンド、依存バージョン |
| `tests/`, `playwright.config.js` | Nodeの単体テスト、ブラウザーテスト |
| `.github/workflows/pages.yml`, `.gitignore` | GitHub Pages公開、生成物の除外 |
| `docs/` | 設計と初期ルール、データ編集手順、素材の出典 |

データベースはジャンル・問題・選択肢の3テーブルです。選択式の正解位置はJSONで管理し、将来の数値・テキストなどの正解形式を追加できます。詳細は [設計と初期ルール](docs/design.md)、[クイズデータ編集ガイド](docs/quiz-data.md)、[素材の出典](docs/assets.md) にまとめています。

## GitHub Pagesへの公開

1. GitHubのリポジトリで **Settings → Pages → Build and deployment → Source** を **GitHub Actions** に設定します。[GitHub公式の公開元設定](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
2. このプロジェクトを `main` ブランチにプッシュします。既にワークフローがある場合、**Actions → Deploy Credit Quest → Run workflow** からも実行できます。
3. ワークフローはロックファイルから依存をインストールし、アセット同期、DB構築、単体テストを実行します。`dist/` をPagesの公開物として配信します。
4. **Actions** の `deploy` ジョブまたは **Settings → Pages** に表示されるURLを開きます。このリポジトリの標準URLは `https://kampekin.github.io/Credit-Quest_control/` です。

配信物をローカルで作成するには `npm run build` を実行します。`dist/` には実行に必要な静的ファイルだけが入り、フォント・SQLite・WASMを相対パスで参照します。

## テスト

```sh
npm test
npx playwright install chromium
npm run test:e2e
```

システムにインストール済みのChromeで実行する場合、PowerShellでは `$env:BROWSER_CHANNEL='chrome'` を設定してから `npm run test:e2e` を実行します。

単体テストは座席、入力検証、得点の上下限、ゴール順、二重開始・二重回答、実SQLite、出題一巡、暗号化と破棄を検証します。ブラウザーテストは公開用ファイルを `/Credit-Quest_control/` 配下で配信し、3〜6人の横・縦画面、マウス・タッチ・キーボード、読み込み失敗からの再試行、結果画面を閉じるまでを検証します。iPad Air 11・13インチ相当の縦横表示、時間切れ、SQLの加点、得点ゲージの配置とアニメーションも対象です。WebKitで実行する場合は `npx playwright install webkit` の後、`PLAYWRIGHT_BROWSER=webkit` を環境に設定します。

## 初期版の範囲

クイズは7ジャンル・21問の選択式です。制限時間は30秒、正解時は2点です。問題ごとの値は [quiz-rules.sql](data/quiz-rules.sql) で変更し、`npm run db:build` で反映します。全員ゴールの終了条件は [設定モジュール](js/config.js) で変更できます。Undo、一時停止・再開、PWAなどの将来機能と拡張箇所は [設計書](docs/design.md) に記載しています。
