import { LegalDocument } from '../components/LegalDocument';
import { TERMS } from '../lib/legalContent';

/** Termos de Uso. O texto vem de lib/legalContent. */
export function TermsPage() {
  return <LegalDocument doc={TERMS} other={{ to: '/privacidade', label: 'Política de Privacidade' }} />;
}
