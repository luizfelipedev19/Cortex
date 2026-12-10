import { Mascot } from './Mascot';

/** Indicador de espera das telas de IA: o gato pensando enquanto o provedor responde. */
export function Thinking({ text = 'Pensando…' }: { text?: string }) {
  return (
    <div className="thinking" role="status">
      <Mascot mood="think" size={64} />
      <span>{text}</span>
    </div>
  );
}
