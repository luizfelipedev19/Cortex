import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const VERSION = 'v1';

/** Chave de 32 bytes derivada do segredo do servidor (o mesmo texto sempre dá a mesma chave). */
function deriveKey(secret: string): Buffer {
  return Buffer.from(hkdfSync('sha256', secret, 'cortex-secret-box', 'ai-api-key', 32));
}

/**
 * Guarda um segredo (ex.: chave de API do usuário) cifrado com AES-256-GCM: `v1.iv.tag.texto`, em base64url.
 * O primeiro segredo cifra; todos servem para decifrar (rotação sem perder o que já foi salvo).
 */
export function createSecretBox(secrets: readonly string[]) {
  if (secrets.length === 0) throw new Error('secret-box precisa de pelo menos um segredo');
  const keys = secrets.map(deriveKey);
  return {
    encrypt(plain: string): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', keys[0]!, iv);
      const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
      return [VERSION, iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), body.toString('base64url')].join('.');
    },
    /** `null` quando o texto está corrompido ou foi cifrado com um segredo que não existe mais. */
    decrypt(stored: string): string | null {
      const [v, iv, tag, body] = stored.split('.');
      if (v !== VERSION || !iv || !tag || !body) return null;
      for (const key of keys) {
        try {
          const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
          d.setAuthTag(Buffer.from(tag, 'base64url'));
          return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8');
        } catch {
          /* tenta o próximo segredo */
        }
      }
      return null;
    },
  };
}

export type SecretBox = ReturnType<typeof createSecretBox>;
