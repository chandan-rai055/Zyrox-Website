const http = require('http');
const fs = require('fs');
const path = require('path');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT) || 3000;
const ROOT = path.resolve(__dirname);
const ROOT_REAL = fs.realpathSync(ROOT);

const MAX_URL_LENGTH = 2048;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX) || 180;
const RATE_LIMIT_MAX_ENTRIES = 10000;
const rateBuckets = new Map();

// Periodically evict expired rate-limit entries to prevent unbounded memory growth
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [ip, bucket] of rateBuckets) {
    if (now - bucket.start >= RATE_LIMIT_WINDOW_MS) {
      rateBuckets.delete(ip);
    }
  }
}, RATE_LIMIT_WINDOW_MS);
cleanupTimer.unref();

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.js': 'application/javascript; charset=UTF-8',
  '.json': 'application/json; charset=UTF-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.xml': 'application/xml; charset=UTF-8',
  '.txt': 'text/plain; charset=UTF-8'
});

const BLOCKED_FILES = new Set([
  'server.js',
  'package.json',
  'package-lock.json',
  'readme.md',
  'cname',
  'robots.disallow'
]);

const ALIAS_MAP = Object.freeze(Object.assign(Object.create(null), {
  '/contact-us': '/contact',
  '/about-us': '/about',
  '/work': '/projects',
  '/portfolio': '/projects',
  '/case-studies': '/projects',
  '/service': '/services',
  '/blog': '/blogs',
  '/blogs.html': '/blogs',
  '/articles': '/blogs',
  '/insights': '/blogs',
  '/home': '/'
}));

function buildCsp(isHttps) {
  const directives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://api.fontshare.com",
    "font-src 'self' https://fonts.gstatic.com https://cdn.fontshare.com data:",
    "img-src 'self' data: https://lh3.googleusercontent.com",
    "connect-src 'self' https://api.web3forms.com",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://api.web3forms.com",
    "frame-ancestors 'none'"
  ];
  if (isHttps) {
    directives.push('upgrade-insecure-requests');
  }
  return directives.join('; ');
}

function applySecurityHeaders(res, isHttps) {
  res.setHeader('Content-Security-Policy', buildCsp(isHttps));
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
}

function sendError(res, status, message, isHttps, extraHeaders) {
  if (res.headersSent) return;
  applySecurityHeaders(res, isHttps);
  const headers = Object.assign({ 'Content-Type': 'text/plain; charset=UTF-8' }, extraHeaders || {});
  res.writeHead(status, headers);
  res.end(message);
}

function isRateLimited(ip) {
  const now = Date.now();
  let bucket = rateBuckets.get(ip);
  if (!bucket || now - bucket.start >= RATE_LIMIT_WINDOW_MS) {
    if (!bucket && rateBuckets.size >= RATE_LIMIT_MAX_ENTRIES) {
      return true;
    }
    bucket = { start: now, count: 0 };
    rateBuckets.set(ip, bucket);
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT_MAX;
}

function isInsideRoot(targetPath, rootDir) {
  const rel = path.relative(rootDir, targetPath);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function isDisallowedRelativePath(relPath) {
  if (!relPath) return false;
  const segments = relPath.split(path.sep);
  for (const seg of segments) {
    if (seg.startsWith('.')) return true;
  }
  const lowerRel = relPath.replace(/\\/g, '/').toLowerCase();
  const baseName = path.basename(lowerRel);
  if (BLOCKED_FILES.has(baseName)) return true;

  const ext = path.extname(baseName);
  if (!Object.prototype.hasOwnProperty.call(MIME_TYPES, ext)) return true;

  // Restrict executable client assets and sensitive text/xml files to expected paths
  if (ext === '.js' && !lowerRel.startsWith('js/')) return true;
  if (ext === '.css' && !lowerRel.startsWith('css/')) return true;
  if (ext === '.txt' && lowerRel !== 'robots.txt') return true;
  if (ext === '.xml' && lowerRel !== 'sitemap.xml') return true;

  return false;
}

function sanitizeRedirectTarget(pathname, rawQuery) {
  // Collapse multiple leading slashes to block protocol-relative open redirects (//evil.com)
  const safePath = ('/' + pathname).replace(/^\/+/, '/').replace(/[\r\n]/g, '');
  if (!safePath.startsWith('/') || safePath.startsWith('//')) {
    return '/';
  }
  const safeQuery = rawQuery ? rawQuery.replace(/[\r\n]/g, '') : '';
  return safeQuery ? `${safePath}?${safeQuery}` : safePath;
}

function serve404(req, res, isHttps) {
  const nfPath = path.join(ROOT_REAL, '404.html');
  fs.stat(nfPath, (err, stats) => {
    if (err || !stats.isFile()) {
      return sendError(res, 404, '404 Not Found', isHttps);
    }
    applySecurityHeaders(res, isHttps);
    res.writeHead(404, {
      'Content-Type': 'text/html; charset=UTF-8',
      'Cache-Control': 'no-store'
    });
    if (req.method === 'HEAD') {
      return res.end();
    }
    const stream = fs.createReadStream(nfPath);
    stream.on('error', () => sendError(res, 500, 'Internal Server Error', isHttps));
    stream.pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const isHttps =
    process.env.NODE_ENV === 'production' ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';

  // 0. Rate limiting
  const clientIp = (req.socket && req.socket.remoteAddress) || 'unknown';
  if (isRateLimited(clientIp)) {
    return sendError(res, 429, 'Too Many Requests', isHttps, { 'Retry-After': '60' });
  }

  // 1. Allow only safe read methods
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendError(res, 405, 'Method Not Allowed', isHttps, { Allow: 'GET, HEAD' });
  }

  // 2. Validate URL length and decode safely
  const rawUrl = req.url || '/';
  if (rawUrl.length > MAX_URL_LENGTH) {
    return sendError(res, 414, 'URI Too Long', isHttps);
  }

  const qIndex = rawUrl.indexOf('?');
  const rawPath = qIndex === -1 ? rawUrl : rawUrl.slice(0, qIndex);
  const rawQuery = qIndex === -1 ? '' : rawUrl.slice(qIndex + 1);

  let reqPath;
  try {
    reqPath = decodeURIComponent(rawPath);
  } catch {
    return sendError(res, 400, 'Bad Request', isHttps);
  }

  if (reqPath.includes('\0') || reqPath.includes('\\')) {
    return sendError(res, 400, 'Bad Request', isHttps);
  }

  // Normalize repeated slashes (prevents //evil.com redirects and inconsistent routing)
  reqPath = ('/' + reqPath).replace(/\/{2,}/g, '/');

  // 3. Reject hidden/dotfile paths immediately
  if (reqPath.split('/').some((seg) => seg.startsWith('.') && seg.length > 0)) {
    return sendError(res, 403, '403 Forbidden', isHttps);
  }

  // 4. Clean URL redirect (.html -> extensionless, except Google verification files)
  if (reqPath.endsWith('.html') && !/^\/google[a-f0-9]+\.html$/i.test(reqPath)) {
    let clean = reqPath.slice(0, -5);
    if (clean === '/index') clean = '/';
    const location = sanitizeRedirectTarget(clean, rawQuery);
    applySecurityHeaders(res, isHttps);
    res.writeHead(301, { Location: location });
    res.end();
    return;
  }

  // 5. Redirect alias routes (safe own-property lookup)
  const normPath = reqPath.endsWith('/') && reqPath.length > 1 ? reqPath.slice(0, -1) : reqPath;
  if (Object.prototype.hasOwnProperty.call(ALIAS_MAP, normPath)) {
    const location = sanitizeRedirectTarget(ALIAS_MAP[normPath], rawQuery);
    applySecurityHeaders(res, isHttps);
    res.writeHead(301, { Location: location });
    res.end();
    return;
  }

  // 6. Resolve candidate file paths safely
  const candidateFiles = [];
  if (reqPath === '/' || reqPath === '/home' || reqPath === '/home/') {
    candidateFiles.push(path.join(ROOT_REAL, 'index.html'));
  } else {
    const rel = reqPath.replace(/^\/+/, '').replace(/\/+$/, '');
    candidateFiles.push(
      path.resolve(ROOT_REAL, rel + '.html'),
      path.resolve(ROOT_REAL, rel, 'index.html'),
      path.resolve(ROOT_REAL, rel)
    );
  }

  for (const f of candidateFiles) {
    if (!isInsideRoot(f, ROOT_REAL)) {
      return sendError(res, 403, '403 Forbidden', isHttps);
    }
  }

  function tryNextFile(index) {
    if (index >= candidateFiles.length) {
      return serve404(req, res, isHttps);
    }

    const currentFile = candidateFiles[index];
    fs.stat(currentFile, (err, stats) => {
      if (err) {
        return tryNextFile(index + 1);
      }

      const fileToRead = stats.isDirectory() ? path.join(currentFile, 'index.html') : currentFile;
      fs.realpath(fileToRead, (realErr, realFile) => {
        if (realErr || !isInsideRoot(realFile, ROOT_REAL)) {
          return tryNextFile(index + 1);
        }

        const relPath = path.relative(ROOT_REAL, realFile);
        if (isDisallowedRelativePath(relPath)) {
          return sendError(res, 403, '403 Forbidden', isHttps);
        }

        fs.stat(realFile, (fileStatErr, fileStats) => {
          if (fileStatErr || !fileStats.isFile()) {
            return tryNextFile(index + 1);
          }

          const ext = path.extname(realFile).toLowerCase();
          const contentType = MIME_TYPES[ext] || 'application/octet-stream';

          applySecurityHeaders(res, isHttps);
          res.writeHead(200, {
            'Content-Type': contentType,
            'Content-Length': fileStats.size,
            'Cache-Control': ext === '.html' ? 'no-cache, no-store, must-revalidate' : 'public, max-age=3600'
          });

          if (req.method === 'HEAD') {
            return res.end();
          }

          const stream = fs.createReadStream(realFile);
          stream.on('error', () => sendError(res, 500, 'Internal Server Error', isHttps));
          stream.pipe(res);
        });
      });
    });
  }

  tryNextFile(0);
});

server.on('clientError', (err, socket) => {
  if (err.code === 'ECONNRESET' || !socket.writable) return;
  socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
});

server.listen(PORT, HOST, () => {
  console.log(`Zyrox Media Local Server running at http://${HOST}:${PORT}/ (Clean URLs enabled)`);
});
