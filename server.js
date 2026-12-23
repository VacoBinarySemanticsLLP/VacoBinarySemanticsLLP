require('dotenv').config();

const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const path = require('path');

const githubRoutes = require('./routes/github');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── JWT Auth (HS256, stdlib only) ───
const APP_USERNAME = process.env.APP_USERNAME;
const APP_PASSWORD = process.env.APP_PASSWORD;
if (!APP_USERNAME || !APP_PASSWORD) {
    console.error('Auth disabled: set APP_USERNAME and APP_PASSWORD in .env');
    process.exit(1);
}
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const JWT_TTL_SECONDS = 60 * 60 * 24; // 24 hours

function base64url(input) {
    return Buffer.from(input).toString('base64url');
}

function signToken(payload) {
    const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const body = base64url(JSON.stringify({
        ...payload,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + JWT_TTL_SECONDS
    }));
    const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest('base64url');
    return `${header}.${body}.${sig}`;
}

function verifyToken(token) {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest();
    let actual;
    try {
        actual = Buffer.from(sig, 'base64url');
        const headerObj = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
        const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
        if (headerObj.alg !== 'HS256' || headerObj.typ !== 'JWT') return null;
        if (payload.sub !== APP_USERNAME || typeof payload.exp !== 'number') return null;
        if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
    } catch {
        return null;
    }
    if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
    return true;
}

function safeEqual(a, b) {
    const x = crypto.createHash('sha256').update(String(a ?? '')).digest();
    const y = crypto.createHash('sha256').update(String(b ?? '')).digest();
    return crypto.timingSafeEqual(x, y);
}

function requireAuth(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token || !verifyToken(token)) {
        return res.status(401).json({ error: 'Authentication required' });
    }
    next();
}

// Tiny per-IP login throttle (10 tries / 15 min)
const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

app.use(cors());
app.use(express.json());

// Public: health checks (Docker HEALTHCHECK hits /api/health without a token)
const healthCheck = (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() });
app.get('/health', healthCheck);
app.get('/api/health', healthCheck);

// Public: login
app.post('/api/login', (req, res) => {
    const key = req.ip;
    const now = Date.now();
    const attempt = loginAttempts.get(key);
    if (attempt && now - attempt.start > LOGIN_WINDOW_MS) loginAttempts.delete(key);
    const current = loginAttempts.get(key) || { start: now, count: 0 };
    if (current.count >= 10) {
        return res.status(429).json({ error: 'Too many attempts, try again later' });
    }

    const { username, password } = req.body || {};
    if (!safeEqual(username, APP_USERNAME) || !safeEqual(password, APP_PASSWORD)) {
        current.count++;
        loginAttempts.set(key, current);
        return res.status(401).json({ error: 'Invalid credentials' });
    }
    loginAttempts.delete(key);
    res.json({ token: signToken({ sub: APP_USERNAME }) });
});

// Static files are public (markup/JS carry no secrets); /api/login and /api/health respond above.
app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api', requireAuth, githubRoutes);

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'Invalid JSON' });
    }
    console.error('Server error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
    console.log(`🚀 Dashboard running at http://localhost:${PORT}`);
    console.log(`📊 Organization: ${process.env.ORG_NAME || 'Not set'}`);
});
