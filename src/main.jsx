import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App.jsx';
import { AuthProvider } from './lib/AuthContext.jsx';
import './styles/variables.css';
import './styles/fonts.css';
import './styles/global.css';
import './styles/forms.css';

// Glyph's sign-in window comes back to this site with its answer in the address. Hand it to the tab
// that opened it before anything renders (the window then closes itself). Checked by its address
// so other visits never download the wallet code; tests/wallet-rules-check.mjs watches these names.
const glyphAnswer = new URLSearchParams(location.search).get('privy_cross_app_type') === 'PRIVY_CROSS_APP_CONNECT_RESPONSE';
if (!glyphAnswer || !(await import('@privy-io/cross-app-connect')).completeCrossAppConnectRedirect()) render();

function render() {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <BrowserRouter>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </StrictMode>
  );
}
