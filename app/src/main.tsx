import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './look-v2.css';
import App from './App.tsx';

// Sharper esports look (look-v2.css) is the default for every page.
document.documentElement.classList.add('look-v2');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
