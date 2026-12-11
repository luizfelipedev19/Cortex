export interface PromptExample {
  label: string;
  prompt: string;
}

/** Exemplos de pedido. Quanto mais claro o pedido (total, tempo, nota, pesos, nível), mais próximo do que você quer. */
export const EXAM_PROMPT_EXAMPLES: readonly PromptExample[] = [
  {
    label: 'Certificação (com pesos)',
    prompt:
      'Simulado de AWS Cloud Practitioner, 65 questões, 90 minutos, nota mínima 70%. Distribua pelos 4 domínios com estes pesos: Conceitos de nuvem 24%, Segurança e conformidade 30%, Tecnologia e serviços 34%, Cobrança e suporte 12%. Nível intermediário, questões de cenário.',
  },
  {
    label: 'Iniciante em Linux',
    prompt:
      'Prova de Linux para iniciantes: 30 questões, 45 minutos, nota mínima 60%. Cubra terminal e navegação, permissões, processos, redes e shell script, com foco em comandos reais e o que cada um faz.',
  },
  {
    label: 'Banco de dados (pleno)',
    prompt:
      'Simulado de Banco de Dados nível pleno: 40 questões, 80 minutos, nota mínima 75%. 40% modelagem e SQL avançado, 30% índices e planos de execução (EXPLAIN), 30% transações, níveis de isolamento e locks. Questões difíceis, de cenário.',
  },
  {
    label: 'Concurso (certo ou errado)',
    prompt:
      'Prova para concurso de analista de TI: 50 afirmativas de certo ou errado, 120 minutos. 20 de redes e segurança, 15 de banco de dados, 15 de engenharia de software. Dificuldade média a alta.',
  },
  {
    label: 'Inglês técnico',
    prompt:
      'Prova de inglês técnico (leitura): 25 questões, 40 minutos, nível B1-B2. Interpretação de trechos de documentação de software, vocabulário de tecnologia e conectivos.',
  },
];

export const EXAM_PROMPT_TIPS = [
  'Diga o assunto e o nível (iniciante, intermediário, pleno).',
  'Informe quantas questões, o tempo e a nota mínima, se quiser.',
  'Se tiver pesos por área, escreva as porcentagens.',
  'Peça o formato: cenário, comandos, certo ou errado, múltipla escolha.',
];
