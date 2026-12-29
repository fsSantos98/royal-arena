import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createAppServer as createPokerServer } from './poker/src/server.js';
import { createAppServer as createChessServer } from './chess/src/server.js';
import { closeDb as closeChessDb } from './chess/src/server/db.js';
import { createAppServer as createCheckersServer } from './checkers/src/server.js';
import { closeDb as closeCheckersDb } from './checkers/src/server/db.js';
import { handleArenaApi } from './arena/arenaRouter.js';
import { handleLudoApi } from './ludo/src/server/lanManager.js';
import { handlePoolApi } from './pool/src/server/poolRoomManager.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORTAL_DIR = path.join(__dirname, 'portal');
const ASSETS_DIR = path.join(__dirname, 'src', 'assets', 'images');
const LUDO_PUBLIC_DIR = path.join(__dirname, 'ludo', 'public');
const LUDO_ENGINE_DIR = path.join(__dirname, 'ludo', 'src', 'engine');
const POOL_PUBLIC_DIR = path.join(__dirname, 'pool', 'public');
const POOL_ENGINE_DIR = path.join(__dirname, 'pool', 'src', 'engine');
const THREE_VENDOR_DIR = path.join(__dirname, 'node_modules', 'three');

const ASSET_MIME_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function serveSafeStatic(baseDir, relPath, res) {
  const cleanRel = decodeURIComponent(relPath.split('?')[0]).replace(/^\/+/, '');
  const resolvedBase = path.resolve(baseDir);
  const filePath = path.resolve(resolvedBase, cleanRel || 'index.html');
  if (
    (filePath === resolvedBase || filePath.startsWith(resolvedBase + path.sep)) &&
    fs.existsSync(filePath) &&
    fs.statSync(filePath).isFile()
  ) {
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': ASSET_MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
    return true;
  }
  return false;
}

function getLanUrls(port) {
  const urls = [`http://localhost:${port}`];
  const nets = os.networkInterfaces();
  for (const ifaces of Object.values(nets)) {
    for (const net of ifaces || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

export function createUnifiedServer(port = Number(process.env.PORT || 3000)) {
  const pokerServer = createPokerServer();
  const chessServer = createChessServer({ port });
  const checkersServer = createCheckersServer({ port });

  const server = http.createServer((req, res) => {
    const rawUrl = req.url || '/';

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');

    if (rawUrl.startsWith('/api/arena/')) {
      const host = req.headers.host || `localhost:${port}`;
      const url = new URL(rawUrl, `http://${host}`);
      return handleArenaApi(req, res, url);
    }

    if (rawUrl.startsWith('/assets/')) {
      const reqPath = decodeURIComponent(rawUrl.slice('/assets/'.length).split('?')[0]);
      const safeName = path.basename(reqPath);
      const filePath = path.join(ASSETS_DIR, safeName);
      if (filePath.startsWith(ASSETS_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': ASSET_MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'public, max-age=86400',
        });
        return fs.createReadStream(filePath).pipe(res);
      }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Asset Not Found');
    }

    if (rawUrl === '/poker') {
      res.writeHead(302, { Location: '/poker/' });
      return res.end();
    }
    if (rawUrl === '/chess') {
      res.writeHead(302, { Location: '/chess/' });
      return res.end();
    }
    if (rawUrl === '/checkers') {
      res.writeHead(302, { Location: '/checkers/' });
      return res.end();
    }
    if (rawUrl === '/ludo') {
      res.writeHead(302, { Location: '/ludo/' });
      return res.end();
    }
    if (rawUrl === '/pool') {
      res.writeHead(302, { Location: '/pool/' });
      return res.end();
    }

    if (rawUrl.startsWith('/poker/')) {
      req.url = rawUrl.slice('/poker'.length) || '/';
      return pokerServer.emit('request', req, res);
    }

    if (rawUrl.startsWith('/chess/')) {
      req.url = rawUrl.slice('/chess'.length) || '/';
      return chessServer.emit('request', req, res);
    }

    if (rawUrl.startsWith('/checkers/')) {
      req.url = rawUrl.slice('/checkers'.length) || '/';
      return checkersServer.emit('request', req, res);
    }

    if (rawUrl.startsWith('/ludo/api/')) {
      const host = req.headers.host || `localhost:${port}`;
      const url = new URL(rawUrl, `http://${host}`);
      return handleLudoApi(req, res, url, port);
    }

    if (rawUrl.startsWith('/ludo/engine/')) {
      const subPath = rawUrl.slice('/ludo/engine/'.length);
      if (serveSafeStatic(LUDO_ENGINE_DIR, subPath, res)) return;
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    if (rawUrl.startsWith('/ludo/')) {
      const subPath = rawUrl.slice('/ludo/'.length);
      if (serveSafeStatic(LUDO_PUBLIC_DIR, subPath || 'index.html', res)) return;
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    if (rawUrl.startsWith('/pool/vendor/three/')) {
      const subPath = rawUrl.slice('/pool/vendor/three/'.length);
      if (serveSafeStatic(THREE_VENDOR_DIR, subPath, res)) return;
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    if (rawUrl.startsWith('/pool/engine/')) {
      const subPath = rawUrl.slice('/pool/engine/'.length);
      if (serveSafeStatic(POOL_ENGINE_DIR, subPath, res)) return;
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    if (rawUrl.startsWith('/pool/api/')) {
      const host = req.headers.host || `localhost:${port}`;
      const url = new URL(rawUrl, `http://${host}`);
      return handlePoolApi(req, res, url);
    }

    if (rawUrl.startsWith('/pool/')) {
      const subPath = rawUrl.slice('/pool/'.length);
      if (serveSafeStatic(POOL_PUBLIC_DIR, subPath || 'index.html', res)) return;
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    const pwaFiles = {
      '/manifest.json': { file: 'manifest.json', type: 'application/manifest+json; charset=utf-8', cache: 'no-cache' },
      '/sw.js': { file: 'sw.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache', swHeader: true },
      '/mobile-nav.js': { file: 'mobile-nav.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
      '/icon.svg': { file: 'icon.svg', type: 'image/svg+xml', cache: 'public, max-age=86400' },
      '/pwa-192x192.png': { file: 'pwa-192x192.png', type: 'image/png', cache: 'public, max-age=86400' },
      '/pwa-512x512.png': { file: 'pwa-512x512.png', type: 'image/png', cache: 'public, max-age=86400' },
      '/pwa-maskable-512x512.png': { file: 'pwa-maskable-512x512.png', type: 'image/png', cache: 'public, max-age=86400' },
      '/apple-touch-icon.png': { file: 'apple-touch-icon.png', type: 'image/png', cache: 'public, max-age=86400' },
    };
    const cleanUrl = rawUrl.split('?')[0];
    if (pwaFiles[cleanUrl]) {
      const entry = pwaFiles[cleanUrl];
      const pwaPath = path.join(PORTAL_DIR, 'pwa', entry.file);
      if (fs.existsSync(pwaPath)) {
        const headers = {
          'Content-Type': entry.type,
          'Cache-Control': entry.cache,
        };
        if (entry.swHeader) headers['Service-Worker-Allowed'] = '/';
        res.writeHead(200, headers);
        return fs.createReadStream(pwaPath).pipe(res);
      }
    }

    if (cleanUrl === '/firebase-applet-config.json') {
      const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
      if (fs.existsSync(cfgPath)) {
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-cache',
        });
        return fs.createReadStream(cfgPath).pipe(res);
      }
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      return res.end(JSON.stringify({ error: 'Firebase config not found' }));
    }

    if (cleanUrl === '/arena/profileMetrics.js') {
      if (serveSafeStatic(path.join(__dirname, 'arena'), 'profileMetrics.js', res)) return;
    }

    if (cleanUrl.startsWith('/portal/')) {
      const subPath = cleanUrl.slice('/portal/'.length);
      if (serveSafeStatic(PORTAL_DIR, subPath, res)) return;
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    if (cleanUrl === '/perfil' || cleanUrl === '/perfil/') {
      const perfilPath = path.join(PORTAL_DIR, 'perfil.html');
      if (fs.existsSync(perfilPath)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        return fs.createReadStream(perfilPath).pipe(res);
      }
    }

    if (cleanUrl === '/' || cleanUrl === '/index.html') {
      const indexPath = path.join(PORTAL_DIR, 'index.html');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return fs.createReadStream(indexPath).pipe(res);
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
  });

  return server;
}

export function startUnifiedServer(port = Number(process.env.PORT || 3000)) {
  const server = createUnifiedServer(port);
  server.listen(port, '0.0.0.0', () => {
    const urls = getLanUrls(port);
    console.log('===========================================================');
    console.log('  ROYAL STRATEGY ARENA — Poker, Chess, Checkers & Ludo (Node 24)');
    console.log('===========================================================');
    console.log(`Portal Hub   : ${urls[0]}/`);
    console.log(`Poker GTO    : ${urls[0]}/poker/`);
    console.log(`Chess GM     : ${urls[0]}/chess/`);
    console.log(`Checkers Pro : ${urls[0]}/checkers/`);
    console.log(`Ludo Royal   : ${urls[0]}/ludo/`);
    console.log(`Sinuca 3D    : ${urls[0]}/pool/`);
    if (urls.length > 1) {
      console.log(`LAN Access   : ${urls.slice(1).join(' | ')}`);
    }
  });

  const shutdown = () => {
    server.close(() => {
      closeChessDb();
      closeCheckersDb();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startUnifiedServer();
}
