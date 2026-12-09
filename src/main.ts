import { registerSW } from 'virtual:pwa-register';
import { startApp } from './app.ts';
import './styles.css';

try {
  registerSW({ immediate: true });
} catch {
  /* Scoring still works if the service worker cannot register. */
}

void startApp();
