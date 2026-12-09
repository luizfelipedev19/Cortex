import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { currentUserId } from '../../lib/tenant.js';

export type ImageKind = 'avatar' | 'banner';

/** Limites do que o servidor guarda (o navegador já reduz a imagem antes de enviar). */
const MAX_BYTES: Record<ImageKind, number> = { avatar: 350_000, banner: 900_000 };

/** Só formatos raster. SVG fica de fora de propósito: pode carregar script. */
const TYPES = {
  'image/jpeg': (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b: Buffer) =>
    b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (b: Buffer) =>
    b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
} as const;

/** O tipo declarado é aceito e bate com os primeiros bytes? (não confiamos no cabeçalho) */
export function isValidImage(contentType: string, body: Buffer): boolean {
  const check = TYPES[contentType as ImageType];
  return !!check && check(body);
}

export type ImageType = keyof typeof TYPES;
export const IMAGE_TYPES = Object.keys(TYPES) as ImageType[];

export function createProfileService(prisma: PrismaClient) {
  const versionField = (kind: ImageKind) => (kind === 'avatar' ? 'avatarVersion' : 'bannerVersion');

  return {
    async save(kind: ImageKind, contentType: string, body: unknown): Promise<{ avatarVersion: number; bannerVersion: number }> {
      if (!Buffer.isBuffer(body) || body.length === 0) throw new AppError(400, 'invalid_image');
      const check = TYPES[contentType as ImageType];
      if (!check) throw new AppError(415, 'unsupported_image_type');
      if (body.length > MAX_BYTES[kind]) throw new AppError(413, 'image_too_large');
      // O tipo declarado precisa bater com os primeiros bytes do arquivo (não confiamos no cabeçalho).
      if (!check(body)) throw new AppError(400, 'invalid_image');

      const userId = currentUserId();
      await prisma.userImage.upsert({
        where: { userId_kind: { userId, kind } },
        create: { userId, kind, contentType, data: new Uint8Array(body) },
        update: { contentType, data: new Uint8Array(body), updatedAt: new Date() },
      });
      return bump(prisma, userId, versionField(kind), 'increment');
    },

    async read(kind: ImageKind): Promise<{ contentType: string; data: Buffer }> {
      const row = await prisma.userImage.findFirst({ where: { kind } });
      if (!row) throw notFound();
      return { contentType: row.contentType, data: Buffer.from(row.data) };
    },

    async remove(kind: ImageKind): Promise<void> {
      const userId = currentUserId();
      await prisma.userImage.deleteMany({ where: { kind } });
      await bump(prisma, userId, versionField(kind), 'reset');
    },
  };
}

/** Versão da imagem: sobe a cada troca (cache-buster) e volta a 0 quando a imagem é removida. */
async function bump(
  prisma: PrismaClient,
  userId: string,
  field: 'avatarVersion' | 'bannerVersion',
  mode: 'increment' | 'reset',
): Promise<{ avatarVersion: number; bannerVersion: number }> {
  const u = await prisma.user.update({
    where: { id: userId },
    data: { [field]: mode === 'reset' ? 0 : { increment: 1 } },
    select: { avatarVersion: true, bannerVersion: true },
  });
  return u;
}
