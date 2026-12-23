import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import './index.css';
import App from './App';
import { useApp } from './store/appStore';
import * as buildingStore from './map/buildingStore';

// Dev-only diagnostic hooks (used by the browser test tooling; not present in production builds).
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__cellnet = useApp;
  (window as unknown as Record<string, unknown>).__buildings = buildingStore;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
