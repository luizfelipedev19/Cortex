import { useState } from 'react';
import type { FormEvent } from 'react';
import { Bot, ExternalLink, ShieldCheck } from 'lucide-react';
import { AI_PRESETS } from '@cortex/shared';
import type { AiProtocol, AiSettings } from '@cortex/shared';
import { getAiSettings, listAiModels, removeAiSettings, saveAiSettings, testAi } from '../api/ai';
import { useLoad } from '../hooks/useLoad';
import { aiErrorText } from '../lib/aiErrors';
import { Loading } from './Loading';

function AiForm({ initial, onSaved }: { initial: AiSettings; onSaved: () => void }) {
  const firstPreset = AI_PRESETS.find((p) => p.id === initial.provider) ?? AI_PRESETS[0]!;
  const [provider, setProvider] = useState(firstPreset.id);
  const [protocol, setProtocol] = useState<AiProtocol>(initial.protocol ?? firstPreset.protocol);
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl ?? firstPreset.baseUrl);
  const [model, setModel] = useState(initial.model ?? firstPreset.model);
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState<'save' | 'test' | 'remove' | 'models' | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const preset = AI_PRESETS.find((p) => p.id === provider);

  function pickPreset(id: string) {
    setProvider(id);
    const p = AI_PRESETS.find((x) => x.id === id);
    if (p && id !== 'custom') {
      setProtocol(p.protocol);
      setBaseUrl(p.baseUrl);
      setModel(p.model);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy('save');
    setMsg(null);
    try {
      await saveAiSettings({ provider, protocol, baseUrl: baseUrl.trim(), model: model.trim(), ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) });
      setApiKey('');
      setMsg({ kind: 'ok', text: 'Configuração salva.' });
      onSaved();
    } catch (err) {
      setMsg({ kind: 'error', text: aiErrorText(err) });
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy('test');
    setMsg(null);
    try {
      const r = await testAi();
      setMsg({ kind: 'ok', text: r.message });
    } catch (err) {
      setMsg({ kind: 'error', text: aiErrorText(err) });
    } finally {
      setBusy(null);
    }
  }

  async function fetchModels() {
    setBusy('models');
    setMsg(null);
    try {
      const r = await listAiModels();
      setModels(r.models);
      setMsg({ kind: 'ok', text: `${r.models.length} modelos encontrados: escolha no campo Modelo.` });
    } catch (err) {
      setMsg({ kind: 'error', text: aiErrorText(err) });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!window.confirm('Remover a chave de IA salva?')) return;
    setBusy('remove');
    try {
      await removeAiSettings();
      setMsg({ kind: 'ok', text: 'Chave removida.' });
      onSaved();
    } catch (err) {
      setMsg({ kind: 'error', text: aiErrorText(err) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <form className="panel stack" onSubmit={(e) => void save(e)} aria-labelledby="ai-title" id="ia">
      <h2 id="ai-title">
        <Bot size={20} strokeWidth={1.75} aria-hidden="true" /> Inteligência artificial
      </h2>
      <p className="muted">
        Use a sua própria chave para gerar exercícios e cronogramas. Funciona com NVIDIA (gratuito), OpenAI, Gemini,
        Groq, OpenRouter, Anthropic ou qualquer serviço compatível.
      </p>

      <label htmlFor="ai-provider">Provedor</label>
      <select id="ai-provider" value={provider} onChange={(e) => pickPreset(e.target.value)}>
        {AI_PRESETS.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>

      <label htmlFor="ai-key">Chave de API</label>
      <input
        id="ai-key"
        type="password"
        autoComplete="off"
        spellCheck={false}
        maxLength={500}
        placeholder={initial.keyHint ? `Salva (${initial.keyHint}). Deixe vazio para manter.` : 'Cole sua chave aqui'}
        value={apiKey}
        onChange={(e) => setApiKey(e.target.value)}
      />
      {preset?.keyUrl && (
        <p className="muted">
          Onde conseguir a chave:{' '}
          <a href={preset.keyUrl} target="_blank" rel="noopener noreferrer">
            {preset.keyUrl.replace('https://', '')} <ExternalLink size={12} aria-hidden="true" />
          </a>
        </p>
      )}

      <label htmlFor="ai-model">Modelo</label>
      <input id="ai-model" required maxLength={120} list="ai-models" value={model} onChange={(e) => setModel(e.target.value)} />
      <datalist id="ai-models">
        {models.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>

      <details open={provider === 'custom'}>
        <summary>Avançado: endereço e formato</summary>
        <div className="stack">
          <label htmlFor="ai-url">Endereço (HTTPS)</label>
          <input id="ai-url" required maxLength={300} value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
          <label htmlFor="ai-protocol">Formato da API</label>
          <select id="ai-protocol" value={protocol} onChange={(e) => setProtocol(e.target.value as AiProtocol)}>
            <option value="openai">Compatível com OpenAI (a maioria)</option>
            <option value="anthropic">Anthropic</option>
          </select>
        </div>
      </details>

      <p className="muted">
        <ShieldCheck size={14} aria-hidden="true" /> A chave fica cifrada no servidor e nunca volta para o navegador.
        O que você pede à IA (tema, notas usadas como base) é enviado ao provedor escolhido.
      </p>

      {msg && (
        <p className={msg.kind === 'error' ? 'error' : 'success'} role={msg.kind === 'error' ? 'alert' : 'status'}>
          {msg.text}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="primary" disabled={busy !== null || (!initial.configured && !apiKey.trim())}>
          {busy === 'save' ? 'Salvando…' : 'Salvar'}
        </button>
        {initial.configured && (
          <>
            <button type="button" disabled={busy !== null} onClick={() => void fetchModels()}>
              {busy === 'models' ? 'Buscando…' : 'Buscar modelos'}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => void test()}>
              {busy === 'test' ? 'Testando…' : 'Testar conexão'}
            </button>
            <button type="button" className="danger" disabled={busy !== null} onClick={() => void remove()}>
              Remover chave
            </button>
          </>
        )}
      </div>
    </form>
  );
}

export function AiSection() {
  const { data, loading, reload } = useLoad((s) => getAiSettings(s), []);
  if (loading && !data) return <Loading rows={2} />;
  if (!data) return null;
  // key: recria o formulário quando a configuração muda (salvar/remover), sem sobrar texto digitado.
  return <AiForm key={`${data.provider}|${data.keyHint}|${data.model}`} initial={data} onSaved={reload} />;
}
