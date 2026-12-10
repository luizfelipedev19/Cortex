# LGPD no Cortexo: o que o sistema faz e o que a operação precisa fazer

> Este documento não é aconselhamento jurídico. Os textos publicados (Termos e Política) foram escritos de boa-fé,
> **sem revisão de advogado(a)**. Antes de abrir ao público, peça uma revisão e confira cada item abaixo.

## O que o sistema já faz (no código)

| Obrigação / boa prática | Como está atendido |
|---|---|
| Transparência (art. 6º, VI e art. 9º) | Política de Privacidade e Termos de Uso no app (`/privacidade`, `/termos`) e na landing |
| Consentimento comprovável (art. 8º) | Aceite obrigatório no cadastro; guarda `terms_accepted_at` e `terms_version` |
| Nova versão dos termos | Mudou `CURRENT_TERMS_VERSION` → todos veem “Atualizamos nossos termos” e precisam aceitar ou sair |
| Acesso e portabilidade (art. 18, II e V) | Configurações → Conta → “Baixar meus dados” (JSON, sem senha e sem chave de IA) |
| Correção (art. 18, III) | Configurações → Conta e Perfil |
| Eliminação (art. 18, VI) | “Excluir minha conta” apaga tudo, inclusive imagens, chave de IA, amizades e registro de aceite |
| Revogar consentimento (art. 18, IX) | Remover a chave de IA, ocultar números dos amigos, desfazer amizades, excluir a conta |
| Minimização (art. 6º, III) | Só nome, e-mail, senha (hash Argon2) e o que a pessoa cria; sem rastreadores de terceiros |
| Segurança (art. 46) | HTTPS + cookie seguro, isolamento entre contas com testes, chave de IA cifrada (AES-256-GCM), limites de tentativa |
| Privacidade por padrão em recursos sociais | Amigos só veem números gerais; pode ocultar |
| Cookies | Só o cookie de sessão (necessário); sem analytics nem publicidade → não precisa de banner de cookies |

## O que a operação PRECISA preencher e conferir

1. **Lacunas nos textos** (`apps/web/src/lib/legalContent.ts`, campo `LEGAL.company` e os `[PROVEDOR …]`/`[PAÍS …]`):
   nome ou razão social, CPF/CNPJ, endereço, e-mail do encarregado, cidade do foro, provedor de hospedagem, provedor
   de e-mail e país do servidor. Aparecem destacadas em amarelo nas páginas até serem preenchidas.
   Depois de editar, rode `pnpm legal:build` para atualizar a landing.
2. **Encarregado (DPO, art. 41):** indicar uma pessoa e um e-mail que alguém realmente leia. Responder pedidos em até 15 dias.
3. **Promessas da política que precisam ser verdade na operação:**
   - cópias de segurança apagadas/substituídas em até **30 dias** (configure a retenção do backup);
   - registros de acesso (IP, data e hora) guardados por **6 meses** e depois apagados (rotação de logs);
   - servidores no local informado e HTTPS ativo;
   - e-mail do sistema enviado pelo provedor informado (`MAIL_PROVIDER`).
4. **Operadores (art. 39):** contratos/termos com a hospedagem e o serviço de e-mail aceitos e arquivados.
5. **Registro das operações de tratamento (art. 37):** manter a tabela abaixo atualizada.
6. **Plano de incidente (art. 48):** quem decide, quem avisa, como avisar a ANPD e os titulares, e onde registrar.
7. **Textos legais:** revisão por advogado(a), principalmente limite de responsabilidade, foro e idade mínima.
8. **Marco Civil (Lei 12.965/2014, art. 15):** confirmar com a assessoria jurídica se a obrigação de guardar logs por 6 meses se aplica ao seu enquadramento.

## Registro das operações de tratamento (modelo)

| Dado | Finalidade | Base legal | Onde fica | Compartilhado com | Prazo |
|---|---|---|---|---|---|
| Nome, e-mail, senha (hash) | Conta e login | Execução de contrato | Banco de dados | Hospedagem | Até excluir a conta |
| Notas, cards, questões, trilhas, estudo | Serviço de estudo | Execução de contrato | Banco de dados | Hospedagem | Até excluir a conta |
| Imagens (perfil, notas) | Personalização / conteúdo | Contrato / consentimento | Banco de dados | Hospedagem | Até excluir |
| Chave de IA (cifrada) | Recursos de IA | Consentimento | Banco de dados | — | Até remover/excluir |
| Texto enviado à IA | Geração a pedido da pessoa | Consentimento | Provedor escolhido | Provedor de IA | Política do provedor |
| Amizades e números gerais | Ranking entre amigos | Consentimento | Banco de dados | Amigos aceitos | Até desfazer/excluir |
| IP, data/hora, rotas | Segurança e obrigação legal | Legítimo interesse / obrigação legal | Logs | Hospedagem | 6 meses |
| Aceite dos termos | Prova do consentimento | Exercício regular de direitos | Banco de dados | — | Até excluir a conta |
| E-mails do sistema | Confirmar e recuperar conta | Execução de contrato | Provedor de e-mail | Provedor de e-mail | Política do provedor |

## Ao mudar o texto dos termos

1. Edite `apps/web/src/lib/legalContent.ts` (e a data em `LEGAL.version`/`updatedLabel`).
2. Atualize `CURRENT_TERMS_VERSION` em `packages/shared/src/schemas/auth.ts` para a mesma data.
3. Rode `pnpm legal:build`.
4. Quem já tem conta verá o aviso de aceite no próximo acesso.
