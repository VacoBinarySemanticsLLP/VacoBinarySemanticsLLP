require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');

const githubRoutes = require('./routes/github');

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Basic Auth ───
const APP_USERNAME = process.env.APP_USERNAME;
const APP_PASSWORD = process.env.APP_PASSWORD;
const AUTH_ENABLED = !!(APP_USERNAME && APP_PASSWORD);

function basicAuth(req, res, next) {
    if (!AUTH_ENABLED) return next();

    const header = req.headers.authorization;
    if (!header || !header.startsWith('Basic ')) {
        res.set('WWW-Authenticate', 'Basic realm="Dashboard"');
        return res.status(401).json({ error: 'Authentication required' });
    }

    const base64 = header.split(' ')[1];
    const decoded = Buffer.from(base64, 'base64').toString('utf-8');
    const [user, pass] = decoded.split(':');

    if (user === APP_USERNAME && pass === APP_PASSWORD) return next();

    res.set('WWW-Authenticate', 'Basic realm="Dashboard"');
    return res.status(401).json({ error: 'Invalid credentials' });
}

app.use(basicAuth);

// Middleware
app.use(cors());
app.use(express.json());

// Serve static files from public/
app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api', githubRoutes);

// Health check (no auth — used by monitoring)
app.get('/health', (req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 404 handler
app.use((req, res) => {
    res.status(404).json({ error: 'Not found' });
});

// Error handler
app.use((err, req, res, next) => {
    console.error('Server error:', err);
    res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => {
    console.log(`🚀 Dashboard running at http://localhost:${PORT}`);
    console.log(`📊 Organization: ${process.env.ORG_NAME || 'Not set'}`);
});