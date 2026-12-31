# データベース設計（DynamoDB）

現状の実装は、読み取りも書き込みもDynamoDBに対して行う。テーブルは `PlayersTable`（プレイヤー）、`MatchesTable`（試合）、`CommentaryRateLimitTable`（実況の日次カウンタ）である。

| 内容 | 参照先 |
|---|---|
| テーブル定義 | `backend/serverless.yml` |
| クライアント | `backend/dynamoClient.js` |
| プレイヤー・試合の読み書き | `backend/repository.js` |
| `saveMatch` の保存処理 | `backend/matchPersistence.js` |
| 実況カウンタの更新 | `backend/commentaryRateLimit.js` |
| 初期データの定義と投入 | `backend/seedData.js`・`backend/seed.js` |

読み取り時にテーブルが空の場合と、取得に失敗した場合は、初期データへフォールバックする。取得失敗時は `[OpsError]` ログを出し、一覧系の応答へ `degraded: true` を付ける（issue #522）。

書き込みに失敗した場合の扱いは、APIごとに異なる。

- `startMatch`: `[OpsError]` ログを出し、対戦結果は通常通り返す（ベストエフォートの記録）。
- `saveMatch`: 500エラーを返す。対AI戦では、試合の記録とレーティング更新を1つのトランザクションで書き込む（issue #520）。

以下は現在のデータ構造を記述したものである。

## 1. データ構造

### 1.1 Players (AI Models)
対戦相手となるAIモデルの定義と基本戦績を管理する。

- **PK**: `playerId` (String) - AIモデルの一識別子 (例: `ai-okano`, `ai-nash`)
- **Attributes**:
  - `name` (String): AIモデル名 (例: "岡野陽一風AI")
  - `type` (String): モデルのタイプ (`personality`, `random`, `rule_based`, `nash`)
  - `rating` (Number): 現在のELOレーティング (初期値はAIごとに `backend/seedData.js` で定義、対戦結果に応じて変動)
  - `winCount` (Number): 勝利数
  - `matchCount` (Number): 対戦数
  - `updatedAt` (String): ISO8601形式の更新日時

学習用パラメーター（重みテーブル）は実装されていない。AIの行動選択は `backend/aiStrategy.js` のヒューリスティック分岐ロジック、または `backend/nash.js` のナッシュ均衡計算によって都度決定される。対戦を重ねてもパラメーターは更新されない。「成長」に相当するのは `rating` のELO更新のみ。

### 1.2 Matches
人間とAIモデル、または人間同士の各対戦結果と詳細なターンログを保持する。

- **PK**: `matchId` (String) - 対戦の一識別子
- **Attributes**:
  - `player1Id` (String): プレイヤー1のID（対AI戦の人間は `"human"`、人間対人間の場合は `"p1"`）
  - `player2Id` (String): プレイヤー2のID（対戦相手AIの `playerId`、人間対人間の場合は `"p2"`）
  - `mode` (String): 対戦モード（`human` または `pvp`）。`saveMatch` で保存した試合のみ
  - `scores` (Map): 最終得点 (`p1`, `p2`)。`startMatch` の記録には含まれない
  - `shocks` (Map): 最終感電回数 (`p1`, `p2`)。`startMatch` の記録には含まれない
  - `winnerId` (String): 勝利プレイヤーのID（引き分けは `"draw"`）
  - `ratingDiff` (Number): この試合によるレーティング変動幅（絶対値）
  - `aiRatingDiff` (Number): AI側の符号付きレーティング変動量。`saveMatch` で保存した試合のみ（人間対人間の場合は `null`）
  - `logs` (List of Map): ターンごとの詳細履歴
    - `turn` (Number): ターン数
    - `chosenChair` (Number): 選択された椅子の番号
    - `isShocked` (Boolean): 感電したかどうか
    - `scores` / `shocks` (Map): そのターン終了時点の得点と感電回数
    - `remainingChairs` (List of Number): そのターン終了時点の残り椅子のリスト
    - `reasoning` (String): AIの理由付きセリフ（人間対人間の場合は無し）
  - `createdAt` (String): ISO8601形式の対戦日時

`logs` の一部の項目は、保存元で異なる。

| 保存元 | 固有の項目 |
|---|---|
| `startMatch`（AI同士） | `setter`・`chooser`（プレイヤー名）、`shockedChairs`（設置された椅子の番号）、`scoreGained`（獲得したスコア） |
| `saveMatch`（人間が参加） | `isHumanSetter`（電流を設置したのが人間か。人間対人間の場合はプレイヤー1か） |

### 1.3 CommentaryRateLimit
Gemini実況を呼び出した回数を、アプリ全体で1日ごとに数える（issue #524）。上限は環境変数 `COMMENTARY_DAILY_LIMIT` で指定する。

- **PK**: `key` (String) - `commentary#global#<日付>`（日付はUTC）
- **Attributes**:
  - `count` (Number): その日の呼び出し回数
  - `expiresAt` (Number): TTLの期限（UNIX時刻の秒）

## 2. アクセスパターン

1. **AIモデル一覧の取得**: `PlayersTable` の全件Scan（`getPlayers`）
2. **レーティング順ランキングの取得**: `PlayersTable` の全件Scan結果をレーティング降順にソート（`getLeaderboard`）
3. **対戦結果の保存**: `MatchesTable` への追加（`startMatch` / `saveMatch`）。同じ `matchId` の試合は上書きしない。
   - 保存時に、参加したAIの `rating` / `winCount` / `matchCount` を加算更新する。人間対人間の場合は更新しない
4. **対戦履歴の取得**: `MatchesTable` をScanし、作成日時の降順で最新50件を返す（`getMatches`、issue #525）。読み取りは最大10ページである。単件は `matchId` でGetする（`getMatchResult`）
5. **実況の日次上限の判定**: `CommentaryRateLimitTable` のカウンタを、上限未満の場合だけ加算する（`generateCommentary`）

データはDynamoDBへ永続化され、再デプロイやコールドスタートでも保持される。
