import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './look-v2.css';
import App from './App.tsx';

// Restyle mock: ?look=v2 turns it on (remembered on this device), ?look=default turns it off.
try {
  const q = new URLSearchParams(location.search).get('look');
  if (q === 'v2') localStorage.setItem('dw-look', 'v2');
  else if (q === 'default') localStorage.removeItem('dw-look');
  if (localStorage.getItem('dw-look') === 'v2') document.documentElement.classList.add('look-v2');
} catch {
  /* storage blocked: keep the default look */
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
