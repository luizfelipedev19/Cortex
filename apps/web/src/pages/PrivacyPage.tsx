import { Link } from 'react-router';

/**
 * Aviso de privacidade da fase de testes. Texto-base em linguagem simples; o responsável pelo serviço
 * precisa conferir os dados de contato e adaptá-lo antes de abrir ao público em geral.
 */
export function PrivacyPage() {
  return (
    <main className="legal">
      <article className="stack">
        <p>
          <Link to="/login">← Voltar</Link>
        </p>
        <h1>Aviso de privacidade</h1>
        <p className="muted">Versão de testes. Este serviço ainda está em desenvolvimento.</p>

        <h2>O que guardamos</h2>
        <ul>
          <li>
            <strong>Dados da conta:</strong> seu nome, seu e-mail e a sua senha (guardada apenas como um código
            irreversível, nunca em texto).
          </li>
          <li>
            <strong>Foto de perfil e banner</strong>, se você optar por enviá-los. Ficam visíveis apenas para você, e você
            pode removê-los quando quiser.
          </li>
          <li>
            <strong>O que você cria no Cortexo:</strong> notas, cards, questões, simulados, cronograma, tempo de estudo e
            conquistas.
          </li>
          <li>
            <strong>Um cookie de sessão</strong>, necessário para você continuar conectado. Não usamos cookies de
            rastreamento nem publicidade.
          </li>
        </ul>

        <h2>Para que usamos</h2>
        <p>
          Somente para fazer o Cortexo funcionar para você. Não vendemos nem compartilhamos seus dados com terceiros, e o
          conteúdo de cada conta é visível apenas para ela mesma.
        </p>
        <p>
          <strong>Amigos (opcional):</strong> se você adicionar amigos pelo código, eles veem o seu nome e números gerais (XP,
          sequência e estudo da semana). Notas, cards, questões e e-mail nunca são mostrados. Você pode ocultar os números
          ou desfazer a amizade quando quiser, em Amigos e ranking.
        </p>
        <p>
          <strong>Inteligência artificial (opcional):</strong> se você cadastrar a sua chave de um provedor de IA, o que
          você pedir (tema, cronograma e, se escolher, o texto de uma nota) é enviado a esse provedor, sob os termos
          dele. A chave fica cifrada no servidor e você pode removê-la quando quiser em Configurações.
        </p>

        <h2>Seus direitos</h2>
        <ul>
          <li>Corrigir nome e e-mail em <strong>Configurações → Conta</strong>.</li>
          <li>
            <strong>Excluir a conta e todos os dados</strong> a qualquer momento em Configurações → Conta → Excluir
            conta. A exclusão é definitiva.
          </li>
          <li>Exportar as suas questões em Questões → Importar/Exportar, para guardar uma cópia.</li>
        </ul>

        <h2>Fase de testes</h2>
        <p>
          Como o serviço está em testes, podem ocorrer instabilidades e até a limpeza dos dados. Guarde uma cópia do que
          for importante. Sua opinião ajuda a melhorar o sistema: conte o que está bom e o que pode melhorar.
        </p>

        <h2>Contato</h2>
        <p>
          Dúvidas, pedidos sobre seus dados ou feedback: <strong>[e-mail do responsável pelo serviço]</strong>.
        </p>
      </article>
    </main>
  );
}
