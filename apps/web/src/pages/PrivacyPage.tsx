import { LegalDocument } from '../components/LegalDocument';
import { PRIVACY } from '../lib/legalContent';

/** Política de Privacidade (LGPD). O texto vem de lib/legalContent. */
export function PrivacyPage() {
  return <LegalDocument doc={PRIVACY} other={{ to: '/termos', label: 'Termos de Uso' }} />;
}
