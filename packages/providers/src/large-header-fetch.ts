import type { IncomingMessage } from 'node:http';
import type { Readable } from 'node:stream';

const LARGE_HTTP_HEADER_SIZE_BYTES = 131_072; // 128 KB (YouTube responses exceed Undici's 16 KB default)
const MAX_REDIRECTS = 5;
const DEFAULT_HEADER_TIMEOUT_MS = 10_000;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const NO_BODY_STATUSES = new Set([204, 205, 304]);

const originalGlobalFetch = globalThis.fetch;
let cachedFetch: typeof fetch | null = null;

async function loadNodeFetchModules() {
  const [httpMod, httpsMod, zlibMod, streamMod] = await Promise.all([
    import('node:http'),
    import('node:https'),
    import('node:zlib'),
    import('node:stream'),
  ]);
  return {
    httpMod,
    httpsMod,
    zlibMod,
    streamMod,
    httpAgent: new httpMod.Agent({
      keepAlive: true,
      keepAliveMsecs: 15_000,
      maxSockets: 32,
      maxFreeSockets: 8,
    }),
    httpsAgent: new httpsMod.Agent({
      keepAlive: true,
      keepAliveMsecs: 15_000,
      maxSockets: 32,
      maxFreeSockets: 8,
    }),
  };
}

let nodeModsPromise: ReturnType<typeof loadNodeFetchModules> | null = null;

function getNodeFetchModules(): ReturnType<typeof loadNodeFetchModules> {
  if (!nodeModsPromise) {
    nodeModsPromise = loadNodeFetchModules();
  }
  return nodeModsPromise;
}

async function readRequestBodyBuffer(
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  method: string
): Promise<Buffer | undefined> {
  if (method === 'GET' || method === 'HEAD') return undefined;

  const rawBody = init?.body;
  if (rawBody == null) {
    if (typeof Request !== 'undefined' && input instanceof Request && input.body) {
      return Buffer.from(await input.arrayBuffer());
    }
    return undefined;
  }

  if (typeof rawBody === 'string') return Buffer.from(rawBody, 'utf8');
  if (Buffer.isBuffer(rawBody)) return rawBody;
  if (rawBody instanceof ArrayBuffer) return Buffer.from(rawBody);
  if (ArrayBuffer.isView(rawBody)) {
    return Buffer.from(rawBody.buffer, rawBody.byteOffset, rawBody.byteLength);
  }
  if (typeof URLSearchParams !== 'undefined' && rawBody instanceof URLSearchParams) {
    return Buffer.from(rawBody.toString(), 'utf8');
  }
  if (typeof Blob !== 'undefined' && rawBody instanceof Blob) {
    return Buffer.from(await rawBody.arrayBuffer());
  }
  // Fallback for ReadableStream or unknown BodyInit wrapped in Response
  return Buffer.from(await new Response(rawBody).arrayBuffer());
}

/**
 * Returns a `fetch`-compatible function backed by `node:http`/`node:https` with
 * `maxHeaderSize: 131072` so YouTube responses with >16 KB headers do not trigger
 * Undici `UND_ERR_HEADERS_OVERFLOW` inside Node.js or Electron main processes.
 */
export function getLargeHeaderFetch(): typeof fetch {
  if (cachedFetch) return cachedFetch;

  const isNode = typeof process !== 'undefined' && Boolean(process.versions?.node);
  if (!isNode) {
    cachedFetch = globalThis.fetch.bind(globalThis);
    return cachedFetch;
  }

  cachedFetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    // Respect globalThis.fetch mocks injected by Vitest/test suites
    if (globalThis.fetch !== originalGlobalFetch) {
      return globalThis.fetch(input, init);
    }

    const { httpMod, httpsMod, zlibMod, streamMod, httpAgent, httpsAgent } =
      await getNodeFetchModules();

    const initialUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const signal = init?.signal ?? (typeof Request !== 'undefined' && input instanceof Request ? input.signal : undefined);
    const redirectMode = init?.redirect ?? (typeof Request !== 'undefined' && input instanceof Request ? input.redirect : 'follow');

    let method = (init?.method ?? (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase();
    const headers = new Headers(typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined);
    if (init?.headers) {
      new Headers(init.headers).forEach((value, key) => {
        headers.set(key, value);
      });
    }
    headers.delete('host');
    if (!headers.has('accept-encoding')) {
      headers.set('accept-encoding', 'gzip, deflate, br');
    }

    let bodyBuf = await readRequestBodyBuffer(input, init, method);

    const runRequest = (currentUrlStr: string, redirectsLeft: number): Promise<Response> => {
      if (signal?.aborted) {
        return Promise.reject(signal.reason ?? new DOMException('The operation was aborted.', 'AbortError'));
      }

      const urlObj = new URL(currentUrlStr);
      const isHttps = urlObj.protocol === 'https:';
      const requester = isHttps ? httpsMod.request : httpMod.request;

      const reqHeaders: Record<string, string> = {};
      headers.forEach((value, key) => {
        reqHeaders[key] = value;
      });
      if (bodyBuf && reqHeaders['content-length'] == null) {
        reqHeaders['content-length'] = String(bodyBuf.byteLength);
      }

      return new Promise<Response>((resolve, reject) => {
        let settled = false;
        let activeRes: IncomingMessage | null = null;
        let activeOutputStream: NodeJS.ReadableStream | null = null;
        const cleanupAbort = (): void => {
          if (signal && onAbort) {
            signal.removeEventListener('abort', onAbort);
          }
        };

        const fail = (err: unknown): void => {
          if (settled) return;
          settled = true;
          cleanupAbort();
          reject(err);
        };

        const req = requester(
          {
            protocol: urlObj.protocol,
            hostname: urlObj.hostname,
            port: urlObj.port || undefined,
            path: `${urlObj.pathname}${urlObj.search}`,
            method,
            headers: reqHeaders,
            agent: isHttps ? httpsAgent : httpAgent,
            maxHeaderSize: LARGE_HTTP_HEADER_SIZE_BYTES,
          },
          (res) => {
            // Clear header/connect timeout once upstream starts responding so paused audio streams are not cut off
            req.setTimeout(0);
            activeRes = res;
            const status = res.statusCode ?? 200;
            const statusText = res.statusMessage ?? '';
            const locationHeader = res.headers.location;

            if (REDIRECT_STATUSES.has(status) && locationHeader) {
              res.resume();
              if (redirectMode === 'error') {
                fail(new TypeError(`Unexpected redirect (${status}) for ${currentUrlStr}`));
                return;
              }
              if (redirectMode === 'follow') {
                if (redirectsLeft <= 0) {
                  fail(new TypeError(`Too many redirects for ${currentUrlStr}`));
                  return;
                }
                const nextUrl = new URL(locationHeader, urlObj).toString();
                const nextUrlObj = new URL(nextUrl);
                if (nextUrlObj.origin !== urlObj.origin) {
                  headers.delete('authorization');
                  headers.delete('cookie');
                }
                if (status === 303 || ((status === 301 || status === 302) && method === 'POST')) {
                  method = 'GET';
                  bodyBuf = undefined;
                  headers.delete('content-length');
                  headers.delete('content-type');
                }
                settled = true;
                cleanupAbort();
                void runRequest(nextUrl, redirectsLeft - 1).then(resolve, reject);
                return;
              }
            }

            const respHeaders = new Headers();
            for (const [k, v] of Object.entries(res.headers)) {
              if (v === undefined) continue;
              if (Array.isArray(v)) {
                for (const item of v) respHeaders.append(k, item);
              } else {
                respHeaders.append(k, v);
              }
            }

            if (method === 'HEAD' || NO_BODY_STATUSES.has(status)) {
              res.resume();
              settled = true;
              cleanupAbort();
              resolve(new Response(null, { status, statusText, headers: respHeaders }));
              return;
            }

            const encoding = String(res.headers['content-encoding'] ?? '').trim().toLowerCase();
            let outputStream: NodeJS.ReadableStream = res;

            if (encoding === 'gzip' || encoding === 'x-gzip') {
              const gunzip = zlibMod.createGunzip();
              res.on('error', (err) => gunzip.destroy(err));
              res.pipe(gunzip);
              outputStream = gunzip;
              respHeaders.delete('content-encoding');
              respHeaders.delete('content-length');
            } else if (encoding === 'deflate') {
              const inflate = zlibMod.createInflate();
              res.on('error', (err) => inflate.destroy(err));
              res.pipe(inflate);
              outputStream = inflate;
              respHeaders.delete('content-encoding');
              respHeaders.delete('content-length');
            } else if (encoding === 'br') {
              const brotli = zlibMod.createBrotliDecompress();
              res.on('error', (err) => brotli.destroy(err));
              res.pipe(brotli);
              outputStream = brotli;
              respHeaders.delete('content-encoding');
              respHeaders.delete('content-length');
            }

            activeOutputStream = outputStream;
            const webBody = streamMod.Readable.toWeb(outputStream as Readable) as unknown as ReadableStream<Uint8Array>;
            res.once('end', cleanupAbort);
            res.once('close', cleanupAbort);
            res.once('error', cleanupAbort);

            settled = true;
            resolve(new Response(webBody, { status, statusText, headers: respHeaders }));
          }
        );

        req.setTimeout(DEFAULT_HEADER_TIMEOUT_MS, () => {
          const timeoutErr = new DOMException('Upstream response header timeout', 'TimeoutError');
          req.destroy(timeoutErr);
          fail(timeoutErr);
        });

        const onAbort = (): void => {
          const reason = signal?.reason ?? new DOMException('The operation was aborted.', 'AbortError');
          const err = reason instanceof Error ? reason : new Error(String(reason));
          req.destroy(err);
          try {
            activeRes?.destroy(err);
          } catch {
            // ignore
          }
          try {
            if (activeOutputStream && activeOutputStream !== activeRes) {
              (activeOutputStream as { destroy?: (e?: Error) => void }).destroy?.(err);
            }
          } catch {
            // ignore
          }
          fail(reason);
        };

        if (signal) {
          signal.addEventListener('abort', onAbort, { once: true });
        }

        req.on('error', (err) => {
          fail(err);
        });

        if (bodyBuf) {
          req.end(bodyBuf);
        } else {
          req.end();
        }
      });
    };

    return runRequest(initialUrl, MAX_REDIRECTS);
  }) as typeof fetch;

  return cachedFetch;
}
