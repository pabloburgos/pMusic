import { createServer } from 'node:http';
import { createPMusicApiHandler } from '@pmusic/providers';

const isTransientStreamError = (err: unknown): boolean => {
  const code = (err as { code?: string })?.code ?? '';
  const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err ?? '');
  return (
    code === 'ERR_ASSERTION' ||
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === 'ERR_STREAM_PREMATURE_CLOSE' ||
    code === 'ABORT_ERR' ||
    msg.includes('undici') ||
    msg.includes('assert(!this.paused)') ||
    msg.includes('aborted')
  );
};

process.on('uncaughtException', (err) => {
  if (isTransientStreamError(err)) return;
  console.error('[pMusic Tauri Sidecar] Uncaught exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.warn('[pMusic Tauri Sidecar] Unhandled rejection:', reason);
});

const apiHandler = createPMusicApiHandler();

const server = createServer(async (req, res) => {
  try {
    const handled = await apiHandler(req, res);
    if (!handled && !res.writableEnded) {
      res.statusCode = 404;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.end('Not found');
    }
  } catch (err) {
    if (!res.writableEnded) {
      res.statusCode = 500;
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.end(err instanceof Error ? err.message : 'Internal error');
    }
  }
});
server.keepAliveTimeout = 15_000;
server.headersTimeout = 20_000;

const preferredPort = Number.parseInt(process.env.PMUSIC_SIDECAR_PORT || '47820', 10) || 47820;

const listenOn = (port: number) => {
  server.once('error', () => {
    if (port !== 0) {
      listenOn(0);
    } else {
      process.exit(1);
    }
  });
  server.listen(port, '127.0.0.1', () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    process.stdout.write(`PMUSIC_API_PORT=${actualPort}\n`);
  });
};

listenOn(preferredPort);

const shutdown = () => {
  try {
    server.close();
  } catch {}
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
