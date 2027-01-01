# システムアーキテクチャ設計 (Electric Chair Arena)

## 1. 構成概要
本システムは React (Next.js) をフロントエンドに、AWS Lambda をバックエンドに使用したサーバーレスアーキテクチャで構成される。インフラ管理には OSLS（Serverless Framework v3互換の軽量フォーク。v4のライセンス変更を避けるため採用）を使用する。

## 2. 技術スタック
- **Frontend**: Next.js (React), TypeScript, Tailwind CSS
- **Backend**: AWS Lambda, API Gateway
- **Database**: DynamoDB（`PlayersTable`・`MatchesTable`・`CommentaryRateLimitTable`、`backend/serverless.yml`で定義）。
  - プレイヤーと試合の読み取りは、`backend/repository.js`が`ScanCommand`・`GetCommand`で行う。試合結果とレーティング更新も書き込む。
  - テーブルが空の場合と、取得に失敗した場合は、`backend/seedData.js`の初期データへフォールバックする。
  - 取得失敗時は`[OpsError]`ログを出す。一覧系の応答には`degraded: true`も付ける（issue #522）。
  - `CommentaryRateLimitTable`は、日次上限を数えるカウンタである（issue #524）。実況と、接続元ごとの制限で使う。
- **Infrastructure**: OSLS (Serverless Framework v3互換)
- **AI Integration**: Gemini API は対戦の実況テキスト生成（`generateCommentary`）にのみ使用。AI自体の行動決定はLLMを使わない。`backend/aiStrategy.js` のヒューリスティックロジック（個性付きAI3種・ランダムAI・期待値計算AI）と `backend/nash.js` のナッシュ均衡AIで行う。OpenAI APIは使用していない。
- **運用監視**: 各APIのLambda（`reportClientError`を除く）でエラーが発生すると、CloudWatch Alarm（Errorsメトリクス）が発火する。DynamoDB障害を握りつぶしてフォールバックした場合も、`[OpsError]`ログを数えるMetricFilterとAlarmで検知する（issue #522）。API Gatewayの5xxもAlarmで検知する（issue #536）。いずれもSNS Topic経由で`opsAlert` Lambda（`backend/opsAlertLambda.js`）を起動し、運用監視専用LINE Bot（全プロダクト共通）へ通知する。詳細は`dev-standards/docs/ops-monitoring-pattern.md`を参照する。

## 3. コンポーネント構成

### 3.1 フロントエンド (Next.js)
- **AI選択ロビー**:
  - 対戦するAIモデルの選択、特徴・レーティング・戦績の確認。
  - 人間対AI対戦、人間対人間（ローカルPvP）対戦、リーダーボード、過去のスコアボード一覧への入り口。
- **ゲーム対戦画面**（人間対AI / 人間対人間の2種）:
  - 1〜12のイスの配置を表現した時計状UI。
  - 人間プレイヤーの「イス選択」「電流設置」アクションの入力と、AI（またはもう一方の人間）の応答・判定のアニメーション表現。
- **レーティングボード**:
  - 人間との対戦履歴を通じて変化したAIモデルのランキング表示。
- **過去のスコアボード一覧**:
  - 保存済みの対戦結果を一覧表示する画面。

### 3.2 バックエンド (AWS Lambda / Game Engine)
10個のLambda関数（`backend/serverless.yml`）で構成される。
- **getPlayers / getLeaderboard**:
  - AIモデル一覧、レーティング順のランキングを返す。
- **startMatch / saveMatch**:
  - 対戦の作成、終了後の結果保存とELOレーティング更新（勝敗数・対戦数の加算を含む）。
  - `startMatch`はHTTPで公開しない（issue #524）。`saveMatch`は接続元ごとの日次上限を持つ。
- **getMatches / getMatchResult**:
  - 保存済み対戦の一覧・詳細取得。
- **getAiMove**:
  - 選択されたAIモデル（個性AI3種、ランダムAI、期待値計算AI、ナッシュ均衡AI）の行動選択ロジックを呼び出し、椅子選択/電流設置の意思決定と寸劇調の理由付きセリフを返す。
- **generateCommentary**:
  - Gemini API を呼び出し、対戦の実況テキストを生成する。`GEMINI_API` の未設定時、日次上限の到達時、API呼び出しの失敗時は、モック文言を返す。
- **reportClientError**:
  - フロントエンドのError Boundaryが捕捉した未処理例外を受け取り、CloudWatch Logsへ記録する。接続元ごとの日次上限を持つ。
- **opsAlert**:
  - CloudWatch AlarmがSNS経由で起動する運用監視用の関数。発火したAlarmの内容を運用監視専用LINE Botへ通知する。

学習パラメータ（重みテーブル）の更新機構は実装されていない。AIの「成長」は対戦結果に応じたELOレーティングの加減算のみ。

### 3.3 データベース（DynamoDB）
- **Players (AI Models)**:
  - AIモデルID、モデル名、タイプ（`personality` / `random` / `rule_based` / `nash`）、ELOレーティング、勝利数、対戦数。
- **Matches**:
  - 対戦ID、プレイヤー（人間 or AI）情報、最終スコア、感電回数、勝者、レーティング差分、詳細なターンログ、作成日時。
- **CommentaryRateLimit**:
  - Gemini実況の呼び出しと、接続元ごとのリクエストの日次カウンタ。TTLで自動削除される。

PlayersとMatchesは、DynamoDBテーブル（`PlayersTable`・`MatchesTable`）へ永続化され、複数インスタンス間で共有される。初期データは`backend/seedData.js`に定義し、`backend/seed.js`で投入する。読み取り時にテーブルが空、または取得に失敗した場合は、初期データへフォールバックする。属性の詳細は[`db_design.md`](db_design.md)を参照する。

## 4. インフラ構成図 (イメージ)
```mermaid
graph TD
    User[Human User Browser] --> Frontend[Next.js 静的エクスポート / GitHub Pages]
    Frontend --> APIGateway[Amazon API Gateway]
    APIGateway --> Lambda[AWS Lambda]
    Lambda --> DynamoDB[(DynamoDB Players / Matches / CommentaryRateLimit)]
    Lambda --> LLM[Gemini API（実況生成のみ）]
    Lambda -->|Errors / OpsErrorログ| Alarm[CloudWatch Alarm / MetricFilter]
    APIGateway -->|5xx| Alarm
    Alarm --> SNS[SNS OpsAlertTopic]
    SNS --> OpsAlert[opsAlert Lambda]
    OpsAlert --> LINE[LINE Bot]
```

![インフラ構成図 (rendered)](https://raw.githubusercontent.com/bamiyanapp/Electric-Chair-Arena/docs-diagrams/latest/architecture.png)

## 5. デプロイフロー

### 5.1 ローカル環境でのデプロイ・実行
ローカルで開発・テストを行うための手順は以下の通り。

1. **バックエンド**:
   - `backend` ディレクトリにて、Serverless Offline および DynamoDB Local を利用してローカル環境でAPIとDBを立ち上げる。
   - 必要な依存関係をインストールする: `npm install`
   - ローカル環境を起動する: `npx serverless offline start`
2. **フロントエンド**:
   - `frontend` ディレクトリにて、Next.jsの開発サーバーを立ち上げる。
   - 必要な依存関係をインストールする: `npm install`
   - 開発サーバーを起動する: `npm run dev`
   - ブラウザで `http://localhost:3000` にアクセスし、動作確認を行う。

### 5.2 リモート（本番）環境へのデプロイ
1. **バックエンド**:
   - OSLS (`sls deploy`) により AWS リソース（Lambda, API Gateway, DynamoDB）を構築し、APIエンドポイントを発行する。
2. **フロントエンド**:
   - Next.jsを静的エクスポート（`output: 'export'`）し、GitHub Pagesへデプロイする。
   - デプロイ時に環境変数 (`NEXT_PUBLIC_API_URL`等) でリモートのAPIエンドポイントを指定する。
   - `main`へのpushで`.github/workflows/cd.yml`が、バックエンドとフロントエンドの両方をデプロイする。

## 6. データ保護・CORS・監視

- DynamoDBの`PlayersTable`・`MatchesTable`は、ポイントインタイムリカバリと削除保護を有効にしている。スタック削除・置換でも残る設定（`DeletionPolicy: Retain`・`UpdateReplacePolicy: Retain`）にしている（issue #536）。`CommentaryRateLimitTable`は、TTLで消えるカウンタのため対象外である。
- スタックを作り直す場合、残った同名テーブルがあると作成に失敗する。先に残ったテーブルを削除するか、CloudFormationへインポートしてからデプロイする。削除保護が有効なため、削除前に保護を無効化する。
- APIのCORSは、本番のGitHub Pages（`https://bamiyanapp.github.io`）とローカル開発（`http://localhost:3000`）だけを許可する。許可一覧は`backend/serverless.yml`の`ALLOWED_ORIGINS`と各エンドポイントの`cors.origins`で管理する。
- Lambdaのログ保持期間は30日である。API Gatewayの5xxは`ApiGateway5xxAlarm`で検知し、既存の`OpsAlertTopic`へ通知する。
