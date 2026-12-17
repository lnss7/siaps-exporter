import React from 'react';
import ReactDOM from 'react-dom/client';
import { ThemeProvider, CssBaseline } from '@mui/material';
import { theme } from './theme';
import App from './App';

function renderizar() {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <App />
      </ThemeProvider>
    </React.StrictMode>,
  );
}

// No navegador comum (`npm run dev:web`) não existe a ponte do Electron:
// usa a API falsa, só em desenvolvimento.
if (import.meta.env.DEV && !window.api) {
  import('./mockApi').then(({ criarApiFalsa }) => {
    window.api = criarApiFalsa();
    renderizar();
  });
} else {
  renderizar();
}
