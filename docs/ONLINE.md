## オンライン対戦

別々のブラウザでゲームを開き、一方が「オンライン対戦」→「部屋を作る」を押します。相手は招待リンクか10桁の部屋コードで参加します。手番・捕獲タイマー・配置の検証は専用サーバーが管理します。再読み込み時は同じタブから復帰できます。切断から2分経過するか、サービスが再起動すると部屋は終了します。

### ローカル起動

Node.js 24で `npm ci --include=dev`、`npm run build:online`、`npm start` を順に実行し、http://localhost:3818/ を開いてください。`npm test` で既存エンジンのテストを実行できます。

### 公開先

- Renderでは既存3作品と同じワークスペースから、このリポジトリの `render.yaml` を使います。無料の単一インスタンスでメモリ上に部屋を保持します。
- Cloudflareはこのゲーム専用のWorkerで静的ファイルを配信し、WebSocketだけを専用Renderサービスへ転送します。実際に割り当てられたRenderのHTTPSオリジンを確認し、`npm run build` の後に `npx wrangler deploy --var MEMORIA_RENDER_ORIGIN:https://実際のサービス名.onrender.com` を実行します。
- 独自ドメインは `memoria.mininni-games.com` です。ゲーム一覧の追加分は `site-update/` にあります。
