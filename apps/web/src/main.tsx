import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { AuthProvider } from './auth/AuthContext';
import { applyAppearance, installEffects, loadAppearance } from './lib/appearance';
import '@fontsource-variable/lexend';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './styles/theme.css';
import './styles/vibrant.css';
import './styles/appearance.css';

// Antes de montar a tela: a personalização guardada vale desde o primeiro quadro.
applyAppearance(loadAppearance());
installEffects();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
