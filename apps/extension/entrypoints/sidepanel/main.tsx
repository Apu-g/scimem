import React from 'react';
import ReactDOM from 'react-dom/client';
import '../../assets/main.css';
import App from './App';
import LocalPanel from './LocalPanel';

const SelectedApp = import.meta.env.VITE_SCIMEM_LOCAL_MODE === '1' ? LocalPanel : App;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <SelectedApp />
  </React.StrictMode>,
);