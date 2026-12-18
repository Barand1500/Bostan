import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { DataProvider } from './context/DataContext';
import Intro from './components/Intro';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <DataProvider>
      <App />
      <Intro />
    </DataProvider>
  </StrictMode>,
)
