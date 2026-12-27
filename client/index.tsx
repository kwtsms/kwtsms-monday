import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/global.css';
import { initTheme } from './theme'; // follow the monday theme

const root = document.getElementById('root');
initTheme(); // set the theme attribute before first paint of data
if (root) createRoot(root).render(<App />);
