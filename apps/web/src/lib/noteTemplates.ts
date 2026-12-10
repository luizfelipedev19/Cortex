export interface NoteTemplate {
  id: string;
  name: string;
  /** Para que serve, em uma frase. */
  hint: string;
  title: string;
  bodyMd: string;
}

/**
 * Modelos de nota. Seguem o formato que o "Criar cards desta nota" entende (definições "Termo: texto",
 * termos em **negrito** e títulos com lista), então a nota já nasce pronta para virar flashcards.
 */
export const NOTE_TEMPLATES: readonly NoteTemplate[] = [
  {
    id: 'resumo',
    name: 'Resumo de aula',
    hint: 'Para registrar uma aula ou capítulo e já sair com perguntas.',
    title: 'Resumo: ',
    bodyMd: `## Ideia central
Em uma frase, do que trata este assunto?

## Conceitos-chave
- **Conceito 1**: definição com as suas palavras.
- **Conceito 2**: definição com as suas palavras.

## Como funciona
Explique o passo a passo ou o raciocínio.

## Exemplo
Um caso concreto (comando, número, situação real).

## Dúvidas
- O que ainda não ficou claro?

## Perguntas para a revisão
- Por que isto é assim?
- Quando usar e quando não usar?
`,
  },
  {
    id: 'cornell',
    name: 'Método Cornell',
    hint: 'Anotações à esquerda, palavras-chave à direita e um resumo no fim.',
    title: 'Cornell: ',
    bodyMd: `## Palavras-chave e perguntas
- Pergunta ou termo 1
- Pergunta ou termo 2

## Anotações
Escreva aqui o conteúdo da aula, em frases curtas.

## Resumo (em 3 linhas)
Feche a nota resumindo o que importa, sem olhar as anotações.
`,
  },
  {
    id: 'feynman',
    name: 'Explique com suas palavras',
    hint: 'Técnica Feynman: explicar como se fosse para um iniciante revela o que você ainda não sabe.',
    title: 'Explicando: ',
    bodyMd: `## O que estou explicando
Nome do conceito.

## Explicação simples
Escreva como se fosse para alguém que nunca viu o assunto, sem jargão.

## Onde travei
- Trecho que não consegui explicar:

## Voltei ao material e entendi
Complete aqui o que faltava.

## Analogia
**Analogia**: compare com algo do dia a dia.
`,
  },
  {
    id: 'glossario',
    name: 'Glossário (vira flashcards)',
    hint: 'Uma definição por linha: o Cortexo transforma em cards em um clique.',
    title: 'Glossário: ',
    bodyMd: `Termo 1: definição curta e precisa.
Termo 2: definição curta e precisa.
Termo 3: definição curta e precisa.

## Diferenças que costumam cair
- Termo 1 x Termo 2:
- Termo 2 x Termo 3:
`,
  },
  {
    id: 'erros',
    name: 'Caderno de erros',
    hint: 'Para analisar questões que você errou e não repetir o erro.',
    title: 'Erros: ',
    bodyMd: `## Questão
Cole ou resuma o enunciado.

## O que marquei e por quê

## Resposta certa e o raciocínio

## Tipo de erro
- [ ] Não sabia o conteúdo
- [ ] Li errado o enunciado
- [ ] Confundi dois conceitos
- [ ] Faltou atenção

## Regra para não errar de novo
**Regra**: escreva em uma frase.
`,
  },
];
