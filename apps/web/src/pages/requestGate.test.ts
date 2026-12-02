import { describe, expect, it } from 'vitest';
import { createRequestGate } from './requestGate';

describe('createRequestGate', () => {
  it('só o token mais recente vale', () => {
    const g = createRequestGate();
    const a = g.next();
    const b = g.next();
    expect(g.isCurrent(a)).toBe(false);
    expect(g.isCurrent(b)).toBe(true);
  });
  it('invalidate descarta a requisição em voo', () => {
    const g = createRequestGate();
    const a = g.next();
    g.invalidate();
    expect(g.isCurrent(a)).toBe(false);
  });
});
