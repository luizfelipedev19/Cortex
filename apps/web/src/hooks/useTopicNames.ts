import { listTopics } from '../api/topics';
import { listTracks } from '../api/tracks';
import { useLoad } from './useLoad';

/** Mapa id do tema → nome, somando todas as trilhas. */
export function useTopicNames() {
  return useLoad(async (s) => {
    const { items } = await listTracks(s);
    const lists = await Promise.all(items.map((t) => listTopics(t.id, s)));
    return new Map(lists.flatMap((l) => l.items).map((t) => [t.id, t.name]));
  }, []);
}
