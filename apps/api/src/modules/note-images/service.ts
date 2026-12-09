import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError, notFound } from '../../lib/errors.js';
import { currentUserId } from '../../lib/tenant.js';
import { isValidImage } from '../profile/service.js';

/** O navegador já reduz a imagem (WebP, até 1600 px) antes de enviar; isto é só a rede de segurança. */
export const MAX_NOTE_IMAGE_BYTES = 2_000_000;
/** Por conta: evita encher o banco com imagens soltas. */
export const MAX_NOTE_IMAGES_PER_USER = 300;

export function createNoteImagesService(prisma: PrismaClient) {
  return {
    async save(contentType: string, body: unknown): Promise<{ id: string; url: string }> {
      if (!Buffer.isBuffer(body) || body.length === 0) throw new AppError(400, 'invalid_image');
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) throw new AppError(415, 'unsupported_image_type');
      if (body.length > MAX_NOTE_IMAGE_BYTES) throw new AppError(413, 'image_too_large');
      if (!isValidImage(contentType, body)) throw new AppError(400, 'invalid_image');
      if ((await prisma.noteImage.count()) >= MAX_NOTE_IMAGES_PER_USER) throw new AppError(409, 'image_quota_exceeded');
      const row = await prisma.noteImage.create({
        data: { userId: currentUserId(), contentType, data: new Uint8Array(body) },
        select: { id: true },
      });
      return { id: row.id, url: `/api/v1/note-images/${row.id}` };
    },

    async read(id: string): Promise<{ contentType: string; data: Buffer }> {
      const row = await prisma.noteImage.findFirst({ where: { id } });
      if (!row) throw notFound();
      return { contentType: row.contentType, data: Buffer.from(row.data) };
    },
  };
}
