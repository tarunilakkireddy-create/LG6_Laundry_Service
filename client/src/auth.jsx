import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);

function normalizeUser(user) {
  return user?.role === 'delivery_staff'
    ? { ...user, role: 'delivery' }
    : user;
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('lg6_token'));
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(Boolean(localStorage.getItem('lg6_token')));
  const [authError, setAuthError] = useState('');
  const [profileAttempt, setProfileAttempt] = useState(0);

  useEffect(() => {
    const invalidateSession = () => {
      localStorage.removeItem('lg6_token');
      setToken(null);
      setUser(null);
      setAuthError('');
      setChecking(false);
    };
    window.addEventListener('lg6:auth-invalid', invalidateSession);
    return () => window.removeEventListener('lg6:auth-invalid', invalidateSession);
  }, []);

  useEffect(() => {
    if (!token) {
      setChecking(false);
      return;
    }
    api('/api/auth/profile', { token })
      .then((response) => {
        setUser(normalizeUser(response.data?.user || response.data));
        setAuthError('');
      })
      .catch((error) => {
        if (error.status === 401) {
          localStorage.removeItem('lg6_token');
          setToken(null);
          setUser(null);
          return;
        }
        setAuthError(error.message);
      })
      .finally(() => setChecking(false));
  }, [token, profileAttempt]);

  const saveSession = (data) => {
    localStorage.setItem('lg6_token', data.token);
    setToken(data.token);
    const normalizedUser = normalizeUser(data.user);
    setUser(normalizedUser);
    setAuthError('');
    return normalizedUser;
  };

  const login = async (credentials) => {
    const response = await api('/api/auth/login', { method: 'POST', body: credentials });
    return saveSession(response.data);
  };

  const register = async (details) => {
    const response = await api('/api/auth/register', { method: 'POST', body: details });
    return saveSession(response.data);
  };

  const updateProfile = async (details) => {
    const response = await api('/api/auth/profile', {
      method: 'PUT',
      token,
      body: details
    });
    const updatedUser = normalizeUser(response.data?.user || response.data);
    setUser(updatedUser);
    return updatedUser;
  };

  const logout = async () => {
    try {
      if (token) await api('/api/auth/logout', { method: 'POST', token });
    } finally {
      localStorage.removeItem('lg6_token');
      setToken(null);
      setUser(null);
      setAuthError('');
    }
  };

  const value = useMemo(
    () => ({ token, user, checking, authError, login, register, updateProfile, logout, retryProfile: () => {
      setAuthError('');
      setChecking(true);
      setProfileAttempt((attempt) => attempt + 1);
    } }),
    [token, user, checking, authError]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
