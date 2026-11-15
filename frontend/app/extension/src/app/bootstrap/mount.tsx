import { createRoot } from 'react-dom/client';
import { AuthenticationApp } from './authentication-app';
import './styles.css';
import { AppProviders } from '../providers';
import { appConfig } from '../config';
import { applyDocumentLanguage } from '../../shared/platform';

/** Mount the extension authentication surface. */
export function mount() {
  const container = document.getElementById('root');
  if (!container) throw new Error('Missing root element');
  applyDocumentLanguage();
  createRoot(container).render(
    <AppProviders config={appConfig}>
      <AuthenticationApp />
    </AppProviders>,
  );
}
