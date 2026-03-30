'use strict';

require('dotenv').config();
const express    = require('express');
const helmet     = require('helmet');
const cors       = require('cors');
const session    = require('express-session');
const rateLimit  = require('express-rate-limit');
const Anthropic  = require('@anthropic-ai/sdk');
const fs         = require('fs');
const path       = require('path');

/* ──────────────────────────────────────────────
   環境変数チェック
────────────────────────────────────────────── */
const REQUIRED_ENVS = ['ANTHROPIC_API_KEY', 'SITE_PASSWORD', 'SESSION_SECRET'];
REQUIRED_ENVS.forEach(k => {
  if (!process.env[k]) {
    console.error(`[ERROR] 環境変数 ${k} が設定されていません。.env を確認してください。`);
    process.exit(1);
  }
});

const PORT           = process.env.PORT || 3000;
const ANTHROPIC_KEY  = process.env.ANTHROPIC_API_KEY;
const SITE_PASSWORD  = process.env.SITE_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;

/* ──────────────────────────────────────────────
   ログ設定
────────────────────────────────────────────── */
const LOG_DIR  = path.join(__dirname, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'access.log');

if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

function writeLog(ip, action, detail = '') {
  const ts   = new Date().toISOString();
  const line = `[${ts}] IP=${ip} ACTION=${action}${detail ? ' ' + detail : ''}\n`;
  fs.appendFile(LOG_FILE, line, err => { if (err) console.error('[LOG ERROR]', err.message); });
  console.log(line.trim());
}

/* ──────────────────────────────────────────────
   Anthropic クライアント
────────────────────────────────────────────── */
const anthropic = new Anthropic({ apiKey: ANTHROPIC_KEY });

/* ──────────────────────────────────────────────
   Express セットアップ
────────────────────────────────────────────── */
const app = express();

// プロキシ越しのIP取得（Render等）
app.set('trust proxy', 1);

// セキュリティヘッダー（helmet）
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc:  ["'self'"],
      scriptSrc:   ["'self'", "'unsafe-inline'"],
      styleSrc:    ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc:     ["'self'", 'https://fonts.gstatic.com'],
      connectSrc:  ["'self'"],
      imgSrc:      ["'self'", 'data:'],
      frameSrc:    ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false,
}));

// CORS（同一オリジン前提のため最小設定）
app.use(cors({ origin: false }));

// ボディパーサー
app.use(express.json({ limit: '10kb' }));

// セッション
app.use(session({
  secret:            SESSION_SECRET,
  resave:            false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure:   process.env.NODE_ENV === 'production', // Renderでは自動HTTPS
    maxAge:   24 * 60 * 60 * 1000, // 24時間
    sameSite: 'lax',
  },
}));

/* ──────────────────────────────────────────────
   レートリミット（/api/analyze 専用）
   1IP・1時間あたり 20回まで
────────────────────────────────────────────── */
const analyzeLimit = rateLimit({
  windowMs:          60 * 60 * 1000,
  max:               20,
  standardHeaders:   true,
  legacyHeaders:     false,
  keyGenerator:      req => req.ip,
  handler: (req, res) => {
    writeLog(req.ip, 'RATE_LIMITED');
    res.status(429).json({ error: 'しばらく時間をおいてから再度お試しください。（1時間あたり20回まで）' });
  },
});

/* ──────────────────────────────────────────────
   認証ミドルウェア
────────────────────────────────────────────── */
function requireAuth(req, res, next) {
  if (req.session && req.session.authenticated) return next();
  res.status(401).json({ error: 'ログインが必要です。' });
}

/* ──────────────────────────────────────────────
   静的ファイル（public/）
────────────────────────────────────────────── */
app.use(express.static(path.join(__dirname, 'public')));

/* ──────────────────────────────────────────────
   POST /api/login
   パスワード認証 → セッション発行
────────────────────────────────────────────── */
app.post('/api/login', (req, res) => {
  const { password } = req.body || {};

  if (!password || typeof password !== 'string') {
    return res.status(400).json({ error: 'パスワードを入力してください。' });
  }

  if (password !== SITE_PASSWORD) {
    writeLog(req.ip, 'LOGIN_FAILED');
    return res.status(401).json({ error: 'パスワードが違います。' });
  }

  req.session.authenticated = true;
  writeLog(req.ip, 'LOGIN_OK');
  res.json({ ok: true });
});

/* ──────────────────────────────────────────────
   POST /api/logout
────────────────────────────────────────────── */
app.post('/api/logout', (req, res) => {
  const ip = req.ip;
  req.session.destroy(() => {
    writeLog(ip, 'LOGOUT');
    res.json({ ok: true });
  });
});

/* ──────────────────────────────────────────────
   GET /api/session-check
   セッション有効確認
────────────────────────────────────────────── */
app.get('/api/session-check', (req, res) => {
  res.json({ authenticated: !!(req.session && req.session.authenticated) });
});

/* ──────────────────────────────────────────────
   POST /api/analyze
   Anthropic API 中継（認証＋レートリミット）
────────────────────────────────────────────── */
app.post('/api/analyze', requireAuth, analyzeLimit, async (req, res) => {
  const { system, user } = req.body || {};

  if (!system || !user || typeof system !== 'string' || typeof user !== 'string') {
    return res.status(400).json({ error: 'リクエストの形式が不正です。' });
  }

  // 基本的なサイズ制限（プロンプトが異常に大きい場合を弾く）
  if (system.length > 2000 || user.length > 5000) {
    return res.status(400).json({ error: 'プロンプトのサイズが上限を超えています。' });
  }

  writeLog(req.ip, 'ANALYZE_START');

  try {
    const message = await anthropic.messages.create({
      model:      'claude-sonnet-4-20250514',
      max_tokens: 4000,
      system,
      messages:   [{ role: 'user', content: user }],
    });

    writeLog(req.ip, 'ANALYZE_OK');
    res.json({ text: message.content[0].text });

  } catch (err) {
    writeLog(req.ip, 'ANALYZE_ERROR', err.message);
    const status = err.status || 500;
    const msg    = err.message || 'Anthropic APIエラーが発生しました。';
    res.status(status).json({ error: msg });
  }
});

/* ──────────────────────────────────────────────
   起動
────────────────────────────────────────────── */
app.listen(PORT, () => {
  console.log(`\n✅ Sales Analyzer 起動中`);
  console.log(`   http://localhost:${PORT}\n`);
});
