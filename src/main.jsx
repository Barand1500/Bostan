import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import App from './App';
import { DataProvider } from './context/DataContext';
import { LicenseProvider } from './context/LicenseContext';
import BrandTheme from './components/BrandTheme';
import Intro from './components/Intro';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LicenseProvider>
      <DataProvider>
        <BrandTheme />
        <App />
        <Intro />
      </DataProvider>
    </LicenseProvider>
  </StrictMode>,
)
