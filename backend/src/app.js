const path = require('path');
const express = require('express');
const cors = require('cors');
const apiRoutes = require('./routes');
const storageService = require('./services/storageService');

const app = express();

const allowedOrigins = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const corsOptions = {
  origin: allowedOrigins.length ? allowedOrigins : true,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['Content-Length', 'Content-Type', 'Content-Disposition'],
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json());

const MODEL_MIME_TYPES = {
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.obj': 'text/plain; charset=utf-8',
  '.fbx': 'application/octet-stream',
  '.stl': 'model/stl',
};

// Local disk fallback for uploaded assets & 3D deliverables (when R2 is not configured)
app.use(
  '/uploads',
  (req, res, next) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  },
  express.static(storageService.getUploadsRoot(), {
    dotfiles: 'ignore',
    fallthrough: false,
    setHeaders(res, filePath) {
      const ext = path.extname(filePath).toLowerCase();
      if (MODEL_MIME_TYPES[ext]) {
        res.setHeader('Content-Type', MODEL_MIME_TYPES[ext]);
      }
      res.setHeader('Cache-Control', 'public, max-age=3600');
    },
  })
);

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'arc3d-backend', storage: 'cloudflare-r2' });
});

app.use('/api', apiRoutes);

// Serve static frontend files same-origin from repository root without exposing backend or dotfiles
const frontendRoot = path.resolve(__dirname, '../..');
const ALLOWED_STATIC_DIRS = new Set(['css', 'js', 'assets', 'admin']);

app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  const reqPath = decodeURIComponent(req.path || '/');
  if (reqPath === '/' || reqPath === '/index.html') return next();
  const segments = reqPath.split('/').filter(Boolean);
  if (!segments.length) return next();
  if (segments.some((seg) => seg.startsWith('.'))) {
    return res.status(404).end();
  }
  if (segments.length === 1 && segments[0].toLowerCase().endsWith('.html')) {
    return next();
  }
  if (ALLOWED_STATIC_DIRS.has(segments[0].toLowerCase())) {
    return next();
  }
  return res.status(404).end();
});

app.use(
  express.static(frontendRoot, {
    dotfiles: 'ignore',
    index: 'index.html',
  })
);

// Consistent JSON error responses for static/upload errors (e.g. Multer size limit, missing /uploads file)
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ message: 'Uploaded file exceeds the maximum allowed size' });
  }
  if (err && (err.status === 404 || err.statusCode === 404)) {
    return res.status(404).json({ message: 'File not found' });
  }
  if (err && err.status && err.status < 500) {
    return res.status(err.status).json({ message: err.message || 'Request error' });
  }
  return res.status(500).json({ message: err?.message || 'Internal server error' });
});

module.exports = app;