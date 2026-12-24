import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createRequestHandler } from './server/router.js';
import { defaultWalletStore } from './server/walletStore.js';
import { defaultSessionManager } from './server/sessionManager.js';
import { defaultRoomManager } from './server/roomManager.js';

export function createAppServer(
  walletStore = defaultWalletStore,
  sessionManager = defaultSessionManager,
  roomManager = defaultRoomManager,
  handHistoryStore = undefined
) {
  const handler = createRequestHandler(walletStore, sessionManager, roomManager, handHistoryStore);
  return http.createServer(handler);
}

export function startServer(port = Number(process.env.PORT) || 3000) {
  const server = createAppServer();
  return new Promise((resolve) => {
    server.listen(port, '0.0.0.0', () => {
      const addr = server.address();
      console.log(`Texas Hold'em GTO Trainer rodando em http://localhost:${addr.port}`);
      resolve(server);
    });
  });
}

// Inicia automaticamente quando executado diretamente (`node src/server.js`)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer();
}
