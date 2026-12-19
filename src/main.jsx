import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { DataProvider } from './context/DataContext';
import { LicenseProvider } from './context/LicenseContext';
import Intro from './components/Intro';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LicenseProvider>
      <DataProvider>
        <App />
        <Intro />
      </DataProvider>
    </LicenseProvider>
  </StrictMode>,
)
