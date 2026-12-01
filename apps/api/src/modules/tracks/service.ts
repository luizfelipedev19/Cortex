import type {
  CreateDomain,
  CreateTrack,
  Domain,
  Track,
  UpdateDomain,
  UpdateTrack,
} from '@cortex/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { notFound } from '../../lib/errors.js';
import { createTracksRepository } from './repository.js';

type TrackRow = NonNullable<Awaited<ReturnType<ReturnType<typeof createTracksRepository>['findById']>>>;
type DomainRow = TrackRow['domains'][number];

const toDomain = (d: DomainRow): Domain => ({
  id: d.id,
  trackId: d.trackId,
  name: d.name,
  weightPercent: d.weightPercent,
  position: d.position,
});

const toTrack = (t: TrackRow): Track => ({
  id: t.id,
  name: t.name,
  description: t.description,
  domains: t.domains.map(toDomain),
  weightTotal: t.domains.reduce((sum, d) => sum + d.weightPercent, 0),
  createdAt: t.createdAt.toISOString(),
  updatedAt: t.updatedAt.toISOString(),
});

export function createTracksService(prisma: PrismaClient) {
  const repo = createTracksRepository(prisma);

  async function requireTrack(id: string): Promise<TrackRow> {
    const track = await repo.findById(id);
    if (!track) throw notFound();
    return track;
  }

  return {
    async list(): Promise<{ items: Track[] }> {
      return { items: (await repo.list()).map(toTrack) };
    },
    async create(input: CreateTrack): Promise<Track> {
      return toTrack(await repo.create({ name: input.name, description: input.description }));
    },
    async update(id: string, input: UpdateTrack): Promise<Track> {
      await requireTrack(id);
      return toTrack(await repo.update(id, { name: input.name, description: input.description }));
    },
    async remove(id: string): Promise<void> {
      await requireTrack(id);
      await repo.remove(id);
    },

    async createDomain(trackId: string, input: CreateDomain): Promise<Domain> {
      await requireTrack(trackId);
      const position = await repo.countDomains(trackId);
      return toDomain(await repo.createDomain({ trackId, ...input, position }));
    },
    async updateDomain(id: string, input: UpdateDomain): Promise<Domain> {
      if (!(await repo.findDomain(id))) throw notFound();
      return toDomain(await repo.updateDomain(id, input));
    },
    async removeDomain(id: string): Promise<void> {
      if (!(await repo.findDomain(id))) throw notFound();
      await repo.deleteDomain(id);
    },
  };
}
