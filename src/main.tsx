import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

function renderFatalFallback(label: string, err: unknown) {
  const root = document.getElementById('root');
  if (!root || root.childElementCount > 0) return;
  const msg = err instanceof Error ? `${err.message}\n${err.stack ?? ''}` : String(err);

  const box = document.createElement('div');
  box.className = 'p-6 font-mono text-sm whitespace-pre-wrap text-red-700';
  const heading = document.createElement('strong');
  heading.textContent = label;
  box.appendChild(heading);
  box.appendChild(document.createTextNode(`\n${msg}`));
  root.appendChild(box);
}

window.addEventListener('error', (e) => {
  renderFatalFallback('Uncaught Error', e.error ?? e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  renderFatalFallback('Unhandled Rejection', e.reason);
});

const rootEl = document.getElementById('root');
if (rootEl) {
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
