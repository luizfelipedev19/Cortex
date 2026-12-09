import { describe, expect, it } from 'vitest';
import { isPublicAddress, safePostJson, SafeHttpError } from '../src/lib/safe-https.js';
import { createSecretBox } from '../src/lib/secret-box.js';
import { extractJson } from '../src/modules/ai/client.js';

describe('isPublicAddress', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255',
    '::1', '::', 'fe80::1', 'fc00::1', 'fd12:3456::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', 'ff02::1',
  ])('%s é recusado', (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });

  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '151.101.1.69', '2606:4700:4700::1111', '::ffff:8.8.8.8'])(
    '%s é aceito',
    (ip) => {
      expect(isPublicAddress(ip)).toBe(true);
    },
  );

  it('texto que não é IP é recusado', () => {
    expect(isPublicAddress('localhost')).toBe(false);
    expect(isPublicAddress('')).toBe(false);
  });
});

describe('safePostJson', () => {
  const code = (p: Promise<unknown>) => p.then(() => 'ok', (e: unknown) => (e instanceof SafeHttpError ? e.code : 'outro'));

  it('só aceita HTTPS', async () => {
    expect(await code(safePostJson('http://example.com/x', {}, {}))).toBe('invalid_url');
  });

  it('recusa endereço interno literal, nuvem e usuário na URL', async () => {
    expect(await code(safePostJson('https://127.0.0.1/x', {}, {}))).toBe('blocked_address');
    expect(await code(safePostJson('https://169.254.169.254/latest/meta-data', {}, {}))).toBe('blocked_address');
    expect(await code(safePostJson('https://[::1]/x', {}, {}))).toBe('blocked_address');
    expect(await code(safePostJson('https://user:pw@example.com/x', {}, {}))).toBe('invalid_url');
    expect(await code(safePostJson('não é url', {}, {}))).toBe('invalid_url');
  });

  it('recusa nome que resolve para endereço interno (localhost)', async () => {
    expect(await code(safePostJson('https://localhost/x', {}, {}, { timeoutMs: 3000 }))).toBe('blocked_address');
  });
});

describe('secret-box', () => {
  it('cifra e decifra, e cada cifragem é diferente', () => {
    const box = createSecretBox(['a'.repeat(40)]);
    const a = box.encrypt('nvapi-segredo');
    const b = box.encrypt('nvapi-segredo');
    expect(a).not.toBe(b);
    expect(a).not.toContain('nvapi');
    expect(box.decrypt(a)).toBe('nvapi-segredo');
  });

  it('segredo errado ou texto adulterado não decifra', () => {
    const box = createSecretBox(['a'.repeat(40)]);
    const enc = box.encrypt('x'.repeat(20));
    expect(createSecretBox(['b'.repeat(40)]).decrypt(enc)).toBeNull();
    const [v, iv, tag, body] = enc.split('.');
    expect(box.decrypt([v, iv, tag, body!.slice(0, -2) + 'AA'].join('.'))).toBeNull();
    expect(box.decrypt('lixo')).toBeNull();
  });

  it('rotação: o segredo antigo na lista ainda decifra', () => {
    const old = createSecretBox(['a'.repeat(40)]);
    const enc = old.encrypt('chave-antiga');
    const rotated = createSecretBox(['n'.repeat(40), 'a'.repeat(40)]);
    expect(rotated.decrypt(enc)).toBe('chave-antiga');
    expect(createSecretBox(['a'.repeat(40)]).decrypt(rotated.encrypt('nova'))).toBeNull();
  });
});

describe('extractJson', () => {
  it('lê JSON puro, com cerca de código e com texto em volta', () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 });
    expect(extractJson('```json\n{"a":[1,2]}\n```')).toEqual({ a: [1, 2] });
    expect(extractJson('Claro! Aqui está:\n{"questions":[]}\nEspero ter ajudado.')).toEqual({ questions: [] });
    expect(extractJson('[1,2,3]')).toEqual([1, 2, 3]);
  });

  it('sem JSON válido lança ai_bad_response', () => {
    expect(() => extractJson('sem json aqui')).toThrow();
    expect(() => extractJson('{quebrado')).toThrow();
  });
});
