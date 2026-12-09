import { lookup as dnsLookup } from 'node:dns';
import type { LookupAddress } from 'node:dns';
import { request } from 'node:https';
import { isIP } from 'node:net';

/** Endereços que o servidor nunca deve acessar a pedido de um usuário (rede interna, nuvem, loopback…). */
export function isPublicAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split('.').map(Number) as [number, number];
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
    if (a === 169 && b === 254) return false; // link-local, inclui o metadata das nuvens
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || (b === 0 && ip.startsWith('192.0.0.')))) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a >= 224) return false; // multicast e reservados
    return true;
  }
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v === '::' || v === '::1') return false;
    // IPv4 mapeado (::ffff:a.b.c.d): vale a regra do IPv4.
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    if (mapped) return isPublicAddress(mapped[1]!);
    if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(v)) return false;
    if (/^f[cd]/.test(v)) return false; // fc00::/7 (privado)
    if (/^fe[89ab]/.test(v)) return false; // fe80::/10 (link-local)
    if (v.startsWith('ff')) return false; // multicast
    if (v.startsWith('64:ff9b:')) return false; // NAT64
    return true;
  }
  return false;
}

/**
 * `lookup` que só entrega endereços públicos. É usado na própria conexão: o endereço checado é o mesmo
 * em que o socket conecta, então trocar o DNS no meio do caminho ("DNS rebinding") não adianta.
 */
function publicOnlyLookup(
  hostname: string,
  options: { all?: boolean; family?: number },
  cb: (err: Error | null, address: string | LookupAddress[], family?: number) => void,
): void {
  dnsLookup(hostname, { all: true, family: options.family ?? 0 }, (err, addrs) => {
    if (err) return cb(err, '', 4);
    const ok = addrs.filter((a) => isPublicAddress(a.address));
    if (ok.length === 0 || ok.length !== addrs.length) return cb(new Error('blocked_address'), '', 4);
    if (options.all) return cb(null, ok);
    return cb(null, ok[0]!.address, ok[0]!.family);
  });
}

export class SafeHttpError extends Error {
  constructor(
    readonly code: 'blocked_address' | 'invalid_url' | 'timeout' | 'too_large' | 'network',
    readonly status?: number,
  ) {
    super(code);
  }
}

export interface SafeResponse {
  status: number;
  text: string;
}

/** HTTPS apenas, sem seguir redirecionamentos, com tempo e tamanho de resposta limitados. */
export function safePostJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  opts: { timeoutMs?: number; maxBytes?: number; method?: 'POST' | 'GET' } = {},
): Promise<SafeResponse> {
  const { timeoutMs = 90_000, maxBytes = 2_000_000 } = opts;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return Promise.reject(new SafeHttpError('invalid_url'));
  }
  if (u.protocol !== 'https:' || u.username || u.password) return Promise.reject(new SafeHttpError('invalid_url'));
  // Endereço IP literal também passa pelo mesmo filtro.
  if (isIP(u.hostname.replace(/^\[|\]$/g, '')) && !isPublicAddress(u.hostname.replace(/^\[|\]$/g, ''))) {
    return Promise.reject(new SafeHttpError('blocked_address'));
  }
  const method = opts.method ?? 'POST';
  const payload = method === 'GET' ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));

  return new Promise((resolve, reject) => {
    // Prazo total que não reinicia: o `timeout` do socket só mede ociosidade e um servidor que goteja bytes o evitaria.
    const settle = <T>(fn: (v: T) => void) => (v: T) => {
      clearTimeout(deadline);
      fn(v);
    };
    const done = settle(resolve);
    const fail = settle(reject);
    const req = request(
      u,
      {
        method,
        headers: method === 'GET' ? headers : { ...headers, 'Content-Type': 'application/json', 'Content-Length': String(payload.length) },
        lookup: publicOnlyLookup as never,
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (c: Buffer) => {
          size += c.length;
          if (size > maxBytes) {
            req.destroy();
            fail(new SafeHttpError('too_large'));
            return;
          }
          chunks.push(c);
        });
        res.on('end', () => done({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString('utf8') }));
        res.on('error', () => fail(new SafeHttpError('network')));
      },
    );
    const deadline = setTimeout(() => {
      req.destroy();
      fail(new SafeHttpError('timeout'));
    }, timeoutMs);
    req.on('timeout', () => {
      req.destroy();
      fail(new SafeHttpError('timeout'));
    });
    req.on('error', (e: Error) => fail(new SafeHttpError(e.message === 'blocked_address' ? 'blocked_address' : 'network')));
    req.end(payload);
  });
}
