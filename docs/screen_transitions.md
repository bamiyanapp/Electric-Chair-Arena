# 画面遷移とURL情報（ブックマーカブル対応）

本プロジェクトでは、ユーザーが特定の画面や状態に直接アクセス（ブックマーク）できるよう、画面遷移とURLを以下のように対応付けます。

## 画面一覧とURLマッピング

現在SPA的に状態管理されている各ビューを、URLのクエリパラメーター（またはパス）を用いて表現します。
変更を最小限に抑え既存の実装を生かすため、主に `?view=` クエリパラメーターを使用する方針とします。

| 画面名 (View) | 状態名 (`currentView`) | URL表現例 | 説明 |
| --- | --- | --- | --- |
| **ロビー画面** | `LOBBY` | `/`（`view`パラメータなし） | アプリのトップ画面。各モードへの入り口およびAI一覧を表示。 |
| **人間対AI画面** | `GAME` | `/?view=GAME` | プレイヤー（人間）がAIと対戦する画面。 |
| **人間対人間の画面** | `PVP_GAME` | `/?view=PVP_GAME` | 2人の人間がローカルで交互に操作して対戦する画面。 |
| **リーダーボード画面** | `LEADERBOARD` | `/?view=LEADERBOARD` | AIのレーティングや勝利数のランキングを表示する画面。 |
| **過去のスコアボード一覧画面** | `SCOREBOARDS` | `/?view=SCOREBOARDS` | 保存済みの対戦結果一覧を表示する画面。 |
| **対戦結果画面** | `RESULT` | `/?view=RESULT` | 対戦終了後の結果を表示する画面。 |

`currentView` の値はそのまま `view` クエリパラメータの値として使われる（大文字のまま、`lobby`/`game`のような小文字化はしない）。`SIMULATOR`（AI同士のシミュレーション対戦）画面は設計時点の構想であり、現状未実装。

## 実装方針 (Next.js App Router)

- `frontend/src/hooks/useSyncedView.ts` において、URLのクエリパラメーターを読み取り・更新します。`next/navigation` の `useSearchParams`, `useRouter`, `usePathname` を利用します。
- `currentView` の初期状態をURLから決定し、ユーザーが画面を切り替えた際には `router.push` または `window.history.pushState` を用いてURLを更新します。
- これにより、ユーザーは特定の画面（例: リーダーボード）のURLをブックマークし、後から直接開くことが可能になります。
