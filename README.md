# Sales Analyzer — 顧客分析AI（社内向けWebアプリ）

> 契約を、科学する。

生年月日 × MBTI から **動物占い × 7セクションの営業戦略** をAIが即生成。
Node.js バックエンドでAPIキーを安全に管理し、社内メンバー全員が同じURLで使えます。

---

## ディレクトリ構成

```
sales-analyzer/
├── server.js          # Express サーバー（APIキー管理・認証）
├── .env               # 環境変数（Gitに含めない）
├── .gitignore
├── package.json
├── render.yaml        # Render デプロイ設定
├── README.md
├── public/
│   └── index.html     # フロントエンド（ログイン画面 + メイン画面）
└── logs/
    └── access.log     # アクセスログ（自動生成）
```

---

## ローカルで動かす場合

### 1. パッケージをインストール

```bash
npm install
```

### 2. `.env` を作成して3つの値を設定

```env
ANTHROPIC_API_KEY=sk-ant-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
SITE_PASSWORD=社内で決めたパスワード
SESSION_SECRET=ランダムな長い文字列（32文字以上推奨）
PORT=3000
```

`SESSION_SECRET` の生成例：
```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 3. サーバーを起動

```bash
npm start
```

### 4. ブラウザで開く

```
http://localhost:3000
```

### 5. `SITE_PASSWORD` に設定したパスワードを入力してログイン

---

## Renderで社内公開する場合

### 1. GitHubにリポジトリを作成

```bash
git init
git add .
git commit -m "Initial commit"
git remote add origin https://github.com/your-org/sales-analyzer.git
git push -u origin main
```

> **注意:** `.gitignore` に `.env` が含まれていることを必ず確認してください。
> APIキーを誤ってコミットしないようにしてください。

### 2. Render.com で「New Web Service」を作成

1. [https://render.com](https://render.com) にアクセスしてログイン
2. ダッシュボードから **「New +」→「Web Service」** をクリック
3. GitHubリポジトリを連携して対象リポジトリを選択

### 3. Environment Variables に以下を設定

| Key | Value |
|-----|-------|
| `ANTHROPIC_API_KEY` | `sk-ant-...` から始まるAnthropicのAPIキー |
| `SITE_PASSWORD` | 社内メンバーに共有するパスワード |
| `SESSION_SECRET` | ランダムな長い文字列（32文字以上） |

### 4. Deploy ボタンを押す

デプロイ完了後、`https://sales-analyzer-xxxx.onrender.com` のようなURLが発行されます。

### 5. 発行されたURLを社内メンバーに共有

全員が同じパスワードでログインして使用できます。

---

## セキュリティ仕様

| 機能 | 内容 |
|------|------|
| APIキー保護 | サーバーサイドのみで管理。フロントには一切露出しない |
| 簡易認証 | パスワード認証 + サーバーセッション（24時間有効） |
| レートリミット | 1IPあたり1時間に20回まで |
| HTTPヘッダー強化 | helmet によるXSS・クリックジャッキング対策 |
| アクセスログ | `logs/access.log` に日時・IPのみを記録（個人情報なし） |

---

## 機能一覧

| 機能 | 説明 |
|------|------|
| 動物占い算出 | 生年月日から60パターンを自動判定 |
| MBTI傾向マッピング | 動物タイプに対応するMBTIを表示（または本人入力） |
| 7セクション分析 | Claude Sonnetが性格・トーク・年齢差・地雷など7項目を生成 |
| 年齢差バッジ | 営業担当と顧客の年齢差に応じたアプローチを提案 |
| 分析履歴 | ブラウザに最大3件を保存・再表示 |
| コピー / PDF | レポート全文のコピー・印刷PDF保存 |

---

## Anthropic APIキーの取得方法

1. [https://console.anthropic.com/](https://console.anthropic.com/) にアクセス
2. アカウント登録・ログイン
3. 左メニューの **「API Keys」** を開く
4. **「Create Key」** でキーを発行
5. 発行された `sk-ant-...` から始まる文字列を `.env` の `ANTHROPIC_API_KEY` に設定

> **注意:** APIキーは課金が発生します。利用料金はAnthropicのダッシュボードで確認できます。
