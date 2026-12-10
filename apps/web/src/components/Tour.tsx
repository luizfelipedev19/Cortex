import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../auth/AuthContext';
import { Mascot } from './Mascot';

export const START_TOUR_EVENT = 'cortexo:start-tour';

interface Step {
  id: string;
  title: string;
  body: string;
  /** Elemento destacado; sem ele o aviso aparece no centro da tela. */
  selector?: string;
  /** Página mostrada ao fundo enquanto o passo está ativo. */
  route?: string;
  /** O alvo fica no menu lateral (no celular, abre a gaveta). */
  menu?: boolean;
}

const link = (href: string) => `.sidebar a[href="${href}"]`;

export const TOUR_STEPS: Step[] = [
  { id: 'home', route: '/', selector: '#conteudo', title: 'Início: o seu painel', body: 'Aqui você vê o que fazer hoje: revisões, tarefas do cronograma, sua sequência de estudo e o resumo da semana. Tudo começa por aqui.' },
  { id: 'menu', route: '/', selector: '.sidebar', menu: true, title: 'Menu lateral', body: 'Tudo fica na barra da esquerda, agrupado pelo momento do estudo: planejar, praticar, guardar conteúdo e acompanhar. No celular, ela abre pelo botão Menu.' },
  { id: 'search', selector: '.sidebar .side-search', menu: true, title: 'Busca', body: 'Encontre qualquer nota, card ou questão. Atalho: aperte a tecla / em qualquer tela.' },
  { id: 'session', route: '/session', selector: link('/session'), menu: true, title: 'Estudar agora', body: 'Não sabe por onde começar? Aqui está o roteiro de hoje, na ordem em que rende mais. É só seguir a próxima etapa.' },
  { id: 'roadmap', route: '/roadmap', selector: link('/roadmap'), menu: true, title: 'Roadmap com IA', body: 'Diga o que quer estudar e a IA monta as etapas e o cronograma. É um recurso de IA: fica bloqueado (cadeado) até você configurar uma credencial. Todo o resto funciona sem IA.' },
  { id: 'tracks', route: '/tracks', selector: link('/tracks'), menu: true, title: 'Trilhas de estudo', body: 'Organize o que você estuda em trilhas e temas, com data de prova. Elas são a base do cronograma e do progresso.' },
  { id: 'plan', route: '/plan', selector: link('/plan'), menu: true, title: 'Cronograma diário', body: 'Suas tarefas dia a dia. Dá para criar à mão, concluir, e levar para o seu calendário (arquivo ICS).' },
  { id: 'review', route: '/review', selector: link('/review'), menu: true, title: 'Revisão de cards', body: 'Flashcards com repetição espaçada: o Cortexo mostra cada card no momento certo, antes de você esquecer.' },
  { id: 'exercises', route: '/exercises', selector: link('/exercises'), menu: true, title: 'Exercícios', body: 'Pratique questões por tema. Quando errar, escreva no caderno de erros com as suas palavras: é o que mais fixa.' },
  { id: 'exams', route: '/exams', selector: link('/exams'), menu: true, title: 'Simulados', body: 'Provas cronometradas com nota e revisão do que você errou.' },
  { id: 'docs', route: '/docs', selector: link('/docs'), menu: true, title: 'Notas e documentos', body: 'Escreva ou importe Word e PDF. De cada nota você cria cards na hora, sem IA, a partir de definições, termos em negrito e listas.' },
  { id: 'cards', route: '/cards', selector: link('/cards'), menu: true, title: 'Meus flashcards', body: 'Todos os seus cards num só lugar, com filtros por tema e tag. Dá para importar do Anki.' },
  { id: 'questions', route: '/questions', selector: link('/questions'), menu: true, title: 'Banco de questões', body: 'Suas questões em coleções, com busca e filtros. Crie as suas, importe de arquivo ou, com IA, gere novas.' },
  { id: 'progress', route: '/progress', selector: link('/progress'), menu: true, title: 'Meu progresso', body: 'Veja o que já domina, onde está fraco e como anda a sua constância.' },
  { id: 'collection', route: '/collection', selector: link('/collection'), menu: true, title: 'Nível, conquistas e coleção', body: 'Estudar dá XP e sobe seu nível. Cada nível desbloqueia itens para a sala do Gato Gênio, e o gato evolui com você.' },
  { id: 'friends', route: '/friends', selector: link('/friends'), menu: true, title: 'Amigos e ranking', body: 'Adicione amigos pelo código e compare a sequência de estudo. Você decide o que aparece para eles.' },
  { id: 'settings', route: '/settings?aba=ia', selector: '.sidebar a[href="/settings"]', menu: true, title: 'Configurações', body: 'Estudo, aparência, conta e a credencial de IA. A IA é opcional e usa a sua própria chave: sem ela, você usa tudo, menos os recursos com cadeado.' },
  { id: 'method', route: '/metodo', selector: link('/metodo'), menu: true, title: 'Montar meu método', body: 'Um assistente que cria a sua trilha, a meta diária e uma rotina de estudo a partir do que você quer estudar, da data e do tempo que tem. Sem IA.' },
  { id: 'end', route: '/', title: 'Tudo pronto!', body: 'O melhor primeiro passo é montar o seu método. Você pode refazer este tour quando quiser, em Configurações → Conta e segurança.' },
];

const PAD = 6;
const key = (id: string) => `cortexo:tour:${id}`;

function saved(id: string): string | null {
  try {
    return localStorage.getItem(key(id));
  } catch {
    return null;
  }
}
function save(id: string, v: 'done' | 'skipped') {
  try {
    localStorage.setItem(key(id), v);
  } catch {
    /* sem armazenamento: o convite volta na próxima visita */
  }
}

const isNarrow = () => window.matchMedia('(max-width: 767px)').matches;

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

/**
 * Tour de primeiro acesso: pergunta se a pessoa quer ser guiada ou explorar sozinha. No tour, a tela escurece e só o
 * elemento do passo fica em destaque, com a página correspondente ao fundo.
 */
export function Tour({ onMenu }: { onMenu: (open: boolean) => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [phase, setPhase] = useState<'idle' | 'ask' | 'tour'>('idle');
  const [index, setIndex] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const askRef = useRef<HTMLButtonElement>(null);
  const step = TOUR_STEPS[index]!;
  const last = index === TOUR_STEPS.length - 1;

  // Convite no primeiro acesso (depois de aceitar os termos) e reinício pelo botão em Configurações.
  useEffect(() => {
    if (user && user.termsAccepted && phase === 'idle' && saved(user.id) === null) setPhase('ask');
  }, [user, phase]);
  useEffect(() => {
    const on = () => {
      setIndex(0);
      setPhase('ask');
    };
    window.addEventListener(START_TOUR_EVENT, on);
    return () => window.removeEventListener(START_TOUR_EVENT, on);
  }, []);

  const finish = useCallback(
    (how: 'done' | 'skipped') => {
      if (user) save(user.id, how);
      setPhase('idle');
      onMenu(false);
    },
    [user, onMenu],
  );

  const measure = useCallback(() => {
    if (!step.selector) return setBox(null);
    const el = document.querySelector(step.selector);
    const r = el?.getBoundingClientRect();
    if (!el || !r || r.width === 0 || r.height === 0) return setBox(null);
    setBox({ top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 });
  }, [step.selector]);

  // Ao mudar de passo: mostra a página, abre o menu (celular), rola até o alvo e mede.
  useEffect(() => {
    if (phase !== 'tour') return;
    if (step.route) void navigate(step.route);
    const timers: number[] = [];
    timers.push(
      window.setTimeout(() => {
        onMenu(Boolean(step.menu) && isNarrow());
        if (step.selector) document.querySelector(step.selector)?.scrollIntoView({ block: 'nearest' });
      }, 120),
    );
    // A gaveta e a página levam um instante para aparecer: mede algumas vezes até estabilizar.
    for (const ms of [200, 450, 800]) timers.push(window.setTimeout(measure, ms));
    return () => timers.forEach(window.clearTimeout);
  }, [phase, index, step, navigate, onMenu, measure]);

  useEffect(() => {
    if (phase !== 'tour') return;
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [phase, measure]);

  // Teclado: setas, Enter e Esc.
  useEffect(() => {
    if (phase !== 'tour') return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') finish('skipped');
      else if (e.key === 'ArrowRight') {
        if (last) finish('done');
        else setIndex((i) => i + 1);
      }
      else if (e.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1));
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, last, finish]);

  useLayoutEffect(() => {
    if (phase === 'tour') popRef.current?.querySelector<HTMLElement>('button.primary')?.focus();
    if (phase === 'ask') askRef.current?.focus();
  }, [phase, index]);

  if (!user || phase === 'idle') return null;

  if (phase === 'ask') {
    return (
      <div className="tour-layer" role="presentation">
        <div className="tour-ask" role="dialog" aria-modal="true" aria-labelledby="tour-ask-title">
          <Mascot mood="cheer" size={96} />
          <h2 id="tour-ask-title">Bem-vindo ao Cortexo!</h2>
          <p>Quer um tour guiado pelas partes da plataforma ou prefere explorar sozinho? Se mudar de ideia, dá para refazer o tour em Configurações.</p>
          <div className="actions">
            <button
              type="button"
              ref={askRef}
              className="primary"
              onClick={() => {
                setIndex(0);
                setPhase('tour');
              }}
            >
              Fazer o tour guiado
            </button>
            <button type="button" onClick={() => finish('skipped')}>
              Explorar sozinho
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Posição do aviso: ao lado do alvo quando cabe; no celular ele vira uma folha na base da tela.
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const W = 340;
  let style: React.CSSProperties | undefined;
  if (box && !isNarrow()) {
    const right = box.left + box.width + 16;
    const left = right + W <= vw ? right : Math.max(12, Math.min(vw - W - 12, box.left));
    const top = right + W <= vw ? Math.max(12, Math.min(vh - 260, box.top)) : Math.min(vh - 260, box.top + box.height + 12);
    style = { top, left, width: W };
  }

  return (
    <div className="tour-layer" role="presentation">
      {box ? <div className="tour-spot" style={box} aria-hidden="true" /> : <div className="tour-dim" aria-hidden="true" />}
      <div
        ref={popRef}
        className={`tour-pop${box ? '' : ' centered'}`}
        style={style}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
      >
        <p className="tour-count">
          Passo {index + 1} de {TOUR_STEPS.length}
        </p>
        <h2 id="tour-title">{step.title}</h2>
        <p id="tour-body">{step.body}</p>
        <div className="actions">
          {index > 0 && (
            <button type="button" onClick={() => setIndex(index - 1)}>
              Voltar
            </button>
          )}
          {last ? (
            <>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  finish('done');
                  void navigate('/metodo');
                }}
              >
                Montar meu método
              </button>
              <button type="button" onClick={() => finish('done')}>
                Concluir
              </button>
            </>
          ) : (
            <>
              <button type="button" className="primary" onClick={() => setIndex(index + 1)}>
                Próximo
              </button>
              <button type="button" className="ghost" onClick={() => finish('skipped')}>
                Pular tour
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
