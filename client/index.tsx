import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/global.css';
import { initTheme } from './theme'; // 2026-12-06 09:18 +03: follow the monday theme, #2225

const root = document.getElementById('root');
initTheme(); // 2026-12-06 09:18 +03: set the theme attribute before first paint of data, #2225
if (root) createRoot(root).render(<App />);
