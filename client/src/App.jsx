import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Home from './pages/Home.jsx';
import AuthPage from './pages/AuthPage.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Toast from './components/Toast.jsx';
import { useState } from 'react';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { roleHomePath } from './rolePaths.js';

function AccessGate({ children, requiredRole }) {
  const { user, checking, authError, retryProfile } = useAuth();
  const location = useLocation();
  const requestedPage = location.pathname.split('/')[2] || 'overview';
  const allowedPages = {
    admin: ['overview', 'orders', 'new-order', 'deliveries', 'users', 'services', 'prices', 'slots', 'reports', 'profile'],
    customer: ['overview', 'orders', 'new-order', 'profile'],
    delivery: ['overview', 'deliveries', 'profile']
  };
  if (checking) return <div className="app-loading"><span className="spinner spinner-blue" /><p>Getting your workspace ready…</p></div>;
  if (authError) return <div className="app-loading"><div className="route-error-card"><strong>Can’t verify your session</strong><p>{authError}</p><button className="button button-primary" onClick={retryProfile}>Try again</button></div></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if (requiredRole && user.role !== requiredRole) {
    return <Navigate to={roleHomePath(user.role)} replace />;
  }
  if (!allowedPages[user.role]?.includes(requestedPage)) {
    return <Navigate to={roleHomePath(user.role)} replace />;
  }
  return children;
}

export default function App() {
  const [toast, setToast] = useState(null);
  const location = useLocation();
  return <ErrorBoundary>
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route path="/app/*" element={<AccessGate><Dashboard onToast={setToast} /></AccessGate>} />
      <Route path="/admin/*" element={<AccessGate requiredRole="admin"><Dashboard onToast={setToast} /></AccessGate>} />
      <Route path="/delivery/*" element={<AccessGate requiredRole="delivery"><Dashboard onToast={setToast} /></AccessGate>} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    <Toast key={location.pathname} toast={toast} onClose={() => setToast(null)} />
  </ErrorBoundary>;
}
