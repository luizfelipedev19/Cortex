/**
 * Texto dos Termos de Uso e da Política de Privacidade (LGPD): fonte única.
 * O app (páginas /termos e /privacidade) e a landing (`pnpm legal:build` gera apps/landing/*.html) leem este arquivo.
 *
 * Marcadores entre colchetes, como [NOME DO RESPONSÁVEL], são lacunas que a operação precisa preencher e saem
 * destacados na tela. IMPORTANTE: este é um modelo de boa-fé escrito sem revisão jurídica. Antes de abrir ao
 * público, um(a) advogado(a) deve revisar o texto e a operação precisa conferir se tudo o que está aqui é verdade.
 * Mudou o texto? Atualize LEGAL.version aqui e CURRENT_TERMS_VERSION em packages/shared/src/schemas/auth.ts.
 */

export type Block = { p: string } | { ul: string[] } | { h3: string };
export interface Section {
  id: string;
  title: string;
  blocks: Block[];
}
export interface Doc {
  title: string;
  intro: string;
  sections: Section[];
}

export const LEGAL = {
  product: 'Cortexo',
  version: '2026-12-09',
  updatedLabel: '9 de dezembro de 2026',
  company: {
    name: '[NOME OU RAZÃO SOCIAL DO RESPONSÁVEL]',
    document: '[CPF OU CNPJ]',
    address: '[ENDEREÇO COMPLETO]',
    email: '[E-MAIL DO ENCARREGADO E DE CONTATO]',
    city: '[CIDADE/UF DO FORO]',
  },
} as const;

const C = LEGAL.company;

export const PRIVACY: Doc = {
  title: 'Política de Privacidade',
  intro:
    'Esta política explica, em linguagem simples, quais dados pessoais o Cortexo trata, para quê, com quem compartilha e quais são os seus direitos, de acordo com a Lei Geral de Proteção de Dados (LGPD, Lei nº 13.709/2018).',
  sections: [
    {
      id: 'quem-somos',
      title: '1. Quem é o responsável pelos seus dados',
      blocks: [
        { p: `O controlador dos dados pessoais é **${C.name}**, inscrito(a) sob o documento ${C.document}, com endereço em ${C.address}.` },
        { p: `O canal para falar sobre dados pessoais (encarregado, ou DPO, nos termos do art. 41 da LGPD) é **${C.email}**.` },
      ],
    },
    {
      id: 'dados',
      title: '2. Quais dados tratamos',
      blocks: [
        { p: 'Tratamos só o que o serviço precisa para funcionar:' },
        {
          ul: [
            '**Conta:** nome, e-mail e senha (a senha é guardada apenas como um código irreversível, nunca em texto).',
            '**Perfil (opcional):** frase de perfil, foto e banner que você enviar.',
            '**Conteúdo de estudo que você cria:** notas, pastas, imagens das notas, cards, questões, trilhas, cronograma, simulados e registros de estudo.',
            '**Uso do sistema:** respostas, tempo de estudo, XP, nível, sequência e conquistas.',
            '**Amigos (opcional):** seu código de convite e as relações de amizade.',
            '**Chave de IA (opcional):** a chave do provedor que você cadastrar, guardada cifrada.',
            '**Registros técnicos:** endereço IP, data e hora e páginas acessadas, para segurança, prevenção de abuso e diagnóstico de erros.',
            '**Aceite dos termos:** a data e a versão que você aceitou.',
          ],
        },
        { p: 'Não pedimos dados sensíveis (como saúde, religião ou biometria) e pedimos que você não os coloque em suas notas. Não coletamos localização, contatos do aparelho nem dados de navegação em outros sites.' },
      ],
    },
    {
      id: 'finalidades',
      title: '3. Para que usamos e em que base legal (art. 7º da LGPD)',
      blocks: [
        {
          ul: [
            '**Criar e manter sua conta e oferecer o serviço de estudo** (execução de contrato, art. 7º, V).',
            '**Segurança, prevenção a fraudes e abuso**, como limitar tentativas de login (legítimo interesse, art. 7º, IX).',
            '**E-mails do sistema**, como confirmar seu endereço e redefinir senha (execução de contrato, art. 7º, V).',
            '**Recursos opcionais** (amigos e ranking, envio de conteúdo à sua IA): por escolha sua, ao usá-los (consentimento, art. 7º, I). Você pode retirar o consentimento a qualquer momento.',
            '**Guardar registros de acesso** pelo prazo que a lei exigir (cumprimento de obrigação legal, art. 7º, II).',
            '**Provar que você aceitou os Termos** (exercício regular de direitos, art. 7º, VI).',
          ],
        },
        { p: 'Não usamos seus dados para publicidade, não os vendemos e não os usamos para perfis de marketing.' },
      ],
    },
    {
      id: 'compartilhamento',
      title: '4. Com quem compartilhamos',
      blocks: [
        { p: 'Só com quem é necessário para o serviço funcionar (operadores) ou quando você manda:' },
        {
          ul: [
            '**Hospedagem e infraestrutura:** o provedor dos servidores onde o sistema roda ([PROVEDOR DE HOSPEDAGEM]).',
            '**E-mail do sistema:** o serviço que envia a confirmação de e-mail e a recuperação de senha ([PROVEDOR DE E-MAIL]).',
            '**Provedor de IA que você escolher:** veja a seção 5.',
            '**Seus amigos no Cortexo:** só se você adicionar amigos; eles veem seu nome e números gerais (XP, sequência e estudo da semana), nunca notas, cards, questões ou e-mail. Você pode ocultar os números ou desfazer a amizade.',
            '**Autoridades:** quando houver obrigação legal ou ordem judicial.',
          ],
        },
        { p: 'Não instalamos rastreadores de publicidade nem ferramentas de análise de terceiros.' },
      ],
    },
    {
      id: 'ia',
      title: '5. Recursos de inteligência artificial',
      blocks: [
        { p: 'Os recursos de IA são opcionais e usam **a sua própria chave** de um provedor que você escolhe (por exemplo NVIDIA, OpenAI, Google, Groq ou Anthropic).' },
        {
          ul: [
            'Quando você pede uma geração (questões, cronograma, roadmap, cards, tutor, explicação de erro), o Cortexo envia ao provedor o que você pediu: o tema, as suas instruções e, nos recursos ligados a uma nota ou questão, o texto dela.',
            'O envio acontece só quando você aciona o recurso, e nada gerado é salvo sem você aprovar.',
            'O provedor trata esses dados sob a política e os termos dele, que o Cortexo não controla. Leia-os antes de usar.',
            'Sua chave fica cifrada no servidor, nunca volta ao navegador e pode ser removida a qualquer momento em Configurações.',
            'Evite colocar nas notas dados pessoais de terceiros, dados sensíveis ou informações confidenciais se for usar os recursos de IA.',
          ],
        },
      ],
    },
    {
      id: 'internacional',
      title: '6. Transferência internacional de dados',
      blocks: [
        { p: 'Os servidores do Cortexo ficam em [PAÍS/CIDADE DO DATACENTER]. Provedores de IA e de e-mail podem tratar dados fora do Brasil. Nesses casos, a transferência ocorre com base no art. 33 da LGPD, buscando provedores que ofereçam grau de proteção adequado ou garantias contratuais, e, no caso da IA, por uma escolha sua.' },
      ],
    },
    {
      id: 'retencao',
      title: '7. Por quanto tempo guardamos',
      blocks: [
        {
          ul: [
            '**Conteúdo e dados da conta:** enquanto a conta existir.',
            '**Exclusão:** ao excluir a conta em Configurações, apagamos seus dados do sistema na hora, incluindo conteúdo, imagens, chave de IA, amizades e o registro de aceite.',
            '**Cópias de segurança:** podem conter seus dados por até 30 dias depois da exclusão, até serem substituídas, e são usadas só para recuperação de desastres.',
            '**Registros de acesso (IP, data e hora):** por 6 meses, conforme o art. 15 do Marco Civil da Internet (Lei nº 12.965/2014), e depois são apagados.',
          ],
        },
      ],
    },
    {
      id: 'direitos',
      title: '8. Seus direitos (art. 18 da LGPD)',
      blocks: [
        { p: 'Você pode, a qualquer momento:' },
        {
          ul: [
            '**Confirmar** que tratamos seus dados e **acessá-los**: em Configurações → Conta → “Baixar meus dados” (arquivo JSON).',
            '**Corrigir** dados incompletos ou desatualizados: em Configurações → Conta (nome, e-mail, senha) e no Perfil.',
            '**Eliminar** seus dados: em Configurações → Conta → “Excluir minha conta”.',
            '**Portabilidade:** o arquivo de “Baixar meus dados” pode ser levado a outro serviço.',
            '**Saber com quem compartilhamos** seus dados: seção 4 desta política.',
            '**Revogar o consentimento** e **se opor** a tratamentos: removendo a chave de IA, ocultando seus números dos amigos, desfazendo amizades ou excluindo a conta.',
            '**Pedir anonimização, bloqueio** ou **revisão** de decisões automatizadas: por e-mail, no contato abaixo. O Cortexo não toma decisões automatizadas que produzam efeitos jurídicos sobre você.',
          ],
        },
        { p: `Para o que não puder fazer sozinho(a) no app, escreva para **${C.email}**. Respondemos em até 15 dias. Você também pode reclamar à Autoridade Nacional de Proteção de Dados (ANPD) em gov.br/anpd.` },
      ],
    },
    {
      id: 'seguranca',
      title: '9. Como protegemos seus dados',
      blocks: [
        {
          ul: [
            'Conexão protegida por HTTPS e cookie de sessão seguro.',
            'Senhas com hash forte (Argon2); chaves de IA cifradas (AES-256-GCM).',
            'Isolamento entre contas: cada dado pertence a uma conta e só ela o acessa, com testes automatizados para isso.',
            'Limites de tentativas de login e de uso para dificultar abuso.',
            'Imagens e dados privados só são entregues à própria conta.',
          ],
        },
        { p: 'Nenhum sistema é 100% seguro. Se houver um incidente que possa causar risco ou dano relevante, comunicaremos você e a ANPD em prazo razoável, conforme o art. 48 da LGPD.' },
      ],
    },
    {
      id: 'cookies',
      title: '10. Cookies e armazenamento no aparelho',
      blocks: [
        { p: 'Usamos um **cookie de sessão**, estritamente necessário para você continuar conectado. Guardamos também no navegador suas preferências (tema e aparência) e, se você instalar o app, arquivos do próprio aplicativo para abrir mais rápido. Não usamos cookies de rastreamento nem de publicidade.' },
      ],
    },
    {
      id: 'menores',
      title: '11. Crianças e adolescentes',
      blocks: [{ p: 'O Cortexo é destinado a pessoas com 18 anos ou mais. Se você tem menos de 18, use apenas com o consentimento e a supervisão de um responsável legal. Se soubermos de uma conta criada sem isso, podemos excluí-la.' }],
    },
    {
      id: 'mudancas',
      title: '12. Mudanças nesta política',
      blocks: [{ p: 'Podemos atualizar esta política. Quando mudar algo relevante, pediremos que você leia e aceite a nova versão ao entrar. A data e a versão vigente estão no topo da página.' }],
    },
    {
      id: 'contato',
      title: '13. Contato',
      blocks: [{ p: `Dúvidas ou pedidos sobre seus dados: **${C.email}**.` }],
    },
  ],
};

export const TERMS: Doc = {
  title: 'Termos de Uso',
  intro: 'Estes termos combinam como você pode usar o Cortexo. Leia com calma: ao criar sua conta ou continuar usando, você concorda com eles e com a Política de Privacidade.',
  sections: [
    {
      id: 'aceite',
      title: '1. Aceite e quem pode usar',
      blocks: [
        { p: `Estes termos são um acordo entre você e **${C.name}** (${C.document}), responsável pelo Cortexo. Para usar, você precisa ter 18 anos ou mais, ou o consentimento de um responsável legal, e capacidade para aceitar estes termos.` },
      ],
    },
    {
      id: 'servico',
      title: '2. O que é o Cortexo',
      blocks: [
        { p: 'O Cortexo é uma ferramenta de estudo: notas, flashcards, questões, simulados, roadmap, cronograma, gamificação e recursos opcionais de inteligência artificial. O serviço está em fase **beta**: pode ter instabilidades, mudar e receber ou perder recursos.' },
      ],
    },
    {
      id: 'conta',
      title: '3. Sua conta',
      blocks: [
        {
          ul: [
            'Informe dados verdadeiros e mantenha o e-mail atualizado e confirmado.',
            'Guarde sua senha: o que for feito pela sua conta é de sua responsabilidade. Avise se suspeitar de uso indevido.',
            'A conta é pessoal e não deve ser vendida ou compartilhada.',
          ],
        },
      ],
    },
    {
      id: 'conteudo',
      title: '4. O seu conteúdo',
      blocks: [
        { p: 'O que você cria (notas, cards, questões, imagens, etc.) continua sendo seu. Você nos autoriza apenas a armazenar e processar esse conteúdo para operar o serviço para você, e a mostrá-lo a quem você escolher (por exemplo, números gerais aos amigos).' },
        { p: 'Você declara ter o direito de usar o conteúdo que envia. **Não envie** conteúdo ilícito, que viole direitos de terceiros ou direitos autorais, como bancos de questões de provas protegidos ou materiais pagos que você não pode copiar. Você responde pelo que coloca no sistema.' },
      ],
    },
    {
      id: 'uso',
      title: '5. Uso aceitável',
      blocks: [
        { p: 'Não é permitido:' },
        {
          ul: [
            'tentar acessar contas, dados ou áreas que não são suas, ou burlar a segurança;',
            'sobrecarregar o serviço, fazer varredura automática (scraping) ou usar robôs sem autorização;',
            'usar o serviço para fraude, assédio, spam ou qualquer atividade ilegal;',
            'copiar, vender ou revender o software, a marca ou o mascote sem autorização.',
          ],
        },
      ],
    },
    {
      id: 'ia',
      title: '6. Recursos de inteligência artificial',
      blocks: [
        {
          ul: [
            'Os recursos de IA usam a chave do provedor que **você** cadastra. Eventuais custos e limites de uso são entre você e o provedor.',
            'O conteúdo gerado por IA pode conter erros, estar desatualizado ou ser impreciso. **Confira antes de confiar**, principalmente para provas e certificações.',
            'O Cortexo não é aconselhamento profissional (jurídico, médico, financeiro etc.) e **não garante aprovação em provas ou resultados**.',
            'Os dados enviados ao provedor seguem a política dele e a nossa Política de Privacidade (seção 5).',
          ],
        },
      ],
    },
    {
      id: 'amigos',
      title: '7. Amigos e ranking',
      blocks: [{ p: 'Os recursos sociais são opcionais. Seus amigos veem apenas seu nome e números gerais de estudo. Você pode ocultar os números, gerar outro código ou desfazer a amizade quando quiser. Use o recurso com respeito: não envie pedidos insistentes nem use nomes ofensivos.' }],
    },
    {
      id: 'disponibilidade',
      title: '8. Disponibilidade e mudanças',
      blocks: [
        { p: 'Trabalhamos para manter o serviço no ar, mas não garantimos funcionamento ininterrupto, principalmente na fase beta. Podemos fazer manutenções, alterar ou encerrar recursos. Recomendamos baixar uma cópia dos seus dados de vez em quando (Configurações → Conta → “Baixar meus dados”).' },
      ],
    },
    {
      id: 'planos',
      title: '9. Planos e pagamento',
      blocks: [{ p: 'Hoje o uso é gratuito. Se passarmos a cobrar por algum recurso, avisaremos com antecedência, explicaremos o que muda e você poderá decidir se quer continuar, sem cobrança retroativa pelo que usou gratuitamente.' }],
    },
    {
      id: 'propriedade',
      title: '10. Propriedade intelectual do Cortexo',
      blocks: [{ p: 'O software, o design, a marca, o nome e o mascote do Cortexo pertencem ao responsável pelo serviço. Estes termos não transferem nenhum direito sobre eles, além do direito de uso do serviço.' }],
    },
    {
      id: 'encerramento',
      title: '11. Suspensão e encerramento',
      blocks: [
        { p: 'Você pode excluir sua conta a qualquer momento em Configurações. Podemos suspender ou encerrar contas que violem estes termos ou a lei, ou que coloquem o serviço ou outras pessoas em risco, avisando sempre que possível. Depois da exclusão, seus dados são tratados como descrito na Política de Privacidade.' },
      ],
    },
    {
      id: 'responsabilidade',
      title: '12. Limite de responsabilidade',
      blocks: [
        { p: 'Na medida permitida pela lei, o Cortexo é oferecido “como está”, e não nos responsabilizamos por perdas indiretas, perda de oportunidades ou de resultados de estudo, nem por conteúdo gerado por IA ou por terceiros. Nada nestes termos afasta direitos que a lei garante a você, como os do Código de Defesa do Consumidor, quando aplicável.' },
      ],
    },
    {
      id: 'privacidade',
      title: '13. Privacidade',
      blocks: [{ p: 'O tratamento de dados pessoais segue a nossa Política de Privacidade, que faz parte destes termos.' }],
    },
    {
      id: 'alteracoes',
      title: '14. Mudanças nos termos',
      blocks: [{ p: 'Podemos atualizar estes termos. Se a mudança for relevante, pediremos que você aceite a nova versão ao entrar. Continuar usando depois de aceitar significa concordar com ela.' }],
    },
    {
      id: 'foro',
      title: '15. Lei aplicável e foro',
      blocks: [{ p: `Estes termos seguem as leis do Brasil. Fica eleito o foro da comarca de ${C.city}, ressalvado o foro do seu domicílio quando a lei de defesa do consumidor assim determinar.` }],
    },
    {
      id: 'contato',
      title: '16. Contato',
      blocks: [{ p: `Dúvidas sobre estes termos: **${C.email}**.` }],
    },
  ],
};
