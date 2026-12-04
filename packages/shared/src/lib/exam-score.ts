export interface DomainShortfall {
  domainId: string;
  requested: number;
  available: number;
}

export interface DomainDistribution {
  perDomain: Record<string, number>;
  requested: Record<string, number>;
  shortfall: DomainShortfall[];
  total: number;
}

interface Entry {
  idx: number;
  weight: number;
}

/**
 * Maior resto (Hamilton) de `m` unidades entre `entries` (pesos > 0).
 * Empate de resto: maior peso, depois a ordem original (idx). Devolve quota por idx.
 */
function hamilton(m: number, entries: Entry[]): Map<number, number> {
  const out = new Map<number, number>();
  const sum = entries.reduce((s, e) => s + e.weight, 0);
  if (m <= 0 || sum <= 0) {
    for (const e of entries) out.set(e.idx, 0);
    return out;
  }
  const rows = entries.map((e) => {
    const exact = m * e.weight;
    const floor = Math.floor(exact / sum);
    return { ...e, floor, rem: exact - floor * sum };
  });
  let left = m - rows.reduce((s, r) => s + r.floor, 0);
  const order = [...rows].sort((a, b) => b.rem - a.rem || b.weight - a.weight || a.idx - b.idx);
  const bonus = new Set<number>();
  for (const r of order) {
    if (left <= 0) break;
    bonus.add(r.idx);
    left--;
  }
  for (const r of rows) out.set(r.idx, r.floor + (bonus.has(r.idx) ? 1 : 0));
  return out;
}

export function distributeByDomain(
  n: number,
  domains: { id: string; weight: number }[],
  available: Record<string, number>,
): DomainDistribution {
  const requested: Record<string, number> = {};
  const perDomain: Record<string, number> = {};
  for (const d of domains) {
    requested[d.id] = 0;
    perDomain[d.id] = 0;
  }
  const eligible: Entry[] = [];
  domains.forEach((d, idx) => {
    if (d.weight > 0) eligible.push({ idx, weight: d.weight });
  });
  const avail = (id: string) => Math.max(0, available[id] ?? 0);

  if (n > 0 && eligible.length > 0) {
    const initial = hamilton(n, eligible);
    let deficit = 0;
    for (const e of eligible) {
      const id = domains[e.idx]!.id;
      const req = initial.get(e.idx) ?? 0;
      const got = Math.min(req, avail(id));
      requested[id] = req;
      perDomain[id] = got;
      deficit += req - got;
    }
    while (deficit > 0) {
      const open = eligible.filter((e) => avail(domains[e.idx]!.id) - perDomain[domains[e.idx]!.id]! > 0);
      if (open.length === 0) break;
      const quotas = hamilton(deficit, open);
      let added = 0;
      for (const e of open) {
        const id = domains[e.idx]!.id;
        const add = Math.min(quotas.get(e.idx) ?? 0, avail(id) - perDomain[id]!);
        perDomain[id] = perDomain[id]! + add;
        added += add;
      }
      if (added === 0) break;
      deficit -= added;
    }
  }

  const shortfall: DomainShortfall[] = [];
  let total = 0;
  for (const d of domains) {
    total += perDomain[d.id]!;
    if (requested[d.id]! > avail(d.id)) {
      shortfall.push({ domainId: d.id, requested: requested[d.id]!, available: avail(d.id) });
    }
  }
  return { perDomain, requested, shortfall, total };
}

export interface ExamScore {
  earnedWeight: number;
  totalWeight: number;
  pct: number;
  scaled: number;
  passed: boolean;
}

/** Nota em aritmética inteira, metade para cima: sem erro de ponto flutuante. */
export function scoreExam(
  items: { weight: number; isCorrect: boolean }[],
  scale: { min: number; max: number; pass: number },
): ExamScore {
  let earned = 0;
  let total = 0;
  for (const i of items) {
    total += i.weight;
    if (i.isCorrect) earned += i.weight;
  }
  const scaled =
    total === 0 ? scale.min : scale.min + Math.floor((2 * earned * (scale.max - scale.min) + total) / (2 * total));
  return {
    earnedWeight: earned,
    totalWeight: total,
    pct: total === 0 ? 0 : earned / total,
    scaled,
    passed: scaled >= scale.pass,
  };
}

export interface DomainBreakdownRow {
  domainId: string | null;
  name: string | null;
  total: number;
  correct: number;
  earnedWeight: number;
  totalWeight: number;
  pct: number;
}

export function domainBreakdown(
  items: { domainId: string | null; domainName: string | null; weight: number; isCorrect: boolean }[],
): DomainBreakdownRow[] {
  const groups = new Map<string | null, DomainBreakdownRow>();
  for (const i of items) {
    let g = groups.get(i.domainId);
    if (!g) {
      g = { domainId: i.domainId, name: i.domainName, total: 0, correct: 0, earnedWeight: 0, totalWeight: 0, pct: 0 };
      groups.set(i.domainId, g);
    }
    g.total++;
    g.totalWeight += i.weight;
    if (i.isCorrect) {
      g.correct++;
      g.earnedWeight += i.weight;
    }
  }
  const rows = [...groups.values()];
  for (const g of rows) g.pct = g.totalWeight === 0 ? 0 : g.earnedWeight / g.totalWeight;
  return rows;
}

/** Invariante da escala da trilha: 0 ≤ min < pass ≤ max ≤ 100000 e target em [min, max]. */
export function validateScale(s: {
  min: number;
  pass: number;
  max: number;
  target: number | null | undefined;
}): 'invalid_scale' | 'invalid_target_score' | null {
  if (!(s.min >= 0 && s.min < s.pass && s.pass <= s.max && s.max <= 100_000)) return 'invalid_scale';
  if (s.target != null && (s.target < s.min || s.target > s.max)) return 'invalid_target_score';
  return null;
}
