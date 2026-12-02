/** Descarta respostas obsoletas: só a requisição do token mais recente (e não invalidado) vale. */
export function createRequestGate() {
  let current = 0;
  return {
    next: () => ++current,
    isCurrent: (token: number) => token === current,
    invalidate: () => {
      current++;
    },
  };
}
