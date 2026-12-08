import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { installButtonSounds } from './button-sounds';
import { installInteractionEffects } from './interaction-effects';
import { installScrollEffects } from './scroll-effects';
installButtonSounds();
installInteractionEffects();
installScrollEffects();
createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
