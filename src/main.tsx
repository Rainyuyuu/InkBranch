import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

function renderFatalFallback(label: string, err: unknown) {
  const root = document.getElementById('root');
  if (!root || root.childElementCount > 0) return;
  const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);
  root.innerHTML = `<div style="padding:24px;font-family:monospace;color:#b84333;white-space:pre-wrap"><strong>${label}</strong>\n${msg.replace(/</g, '&lt;')}</div>`;
}

window.addEventListener('error', (e) => {
  renderFatalFallback('Uncaught Error', e.error ?? e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  renderFatalFallback('Unhandled Rejection', e.reason);
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
