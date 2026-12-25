import { useCallback, useState } from 'react';
import { api, getStoredToken, getStoredUser, storeAuth } from '../api/client';

export function useAuth() {
  const [token, setToken] = useState(() => getStoredToken());
  const [user, setUser] = useState(() => getStoredUser());
  const [authLoading, setAuthLoading] = useState(false);

  const login = useCallback(async (email, password) => {
    setAuthLoading(true);
    try {
      const data = await api.login({ email, password });
      storeAuth(data.token, data.user);
      setToken(data.token);
      setUser(data.user);
      return data.user;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signup = useCallback(async (email, password, name) => {
    setAuthLoading(true);
    try {
      const data = await api.signup({ email, password, name });
      storeAuth(data.token, data.user);
      setToken(data.token);
      setUser(data.user);
      return data.user;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    storeAuth(null, null);
    setToken(null);
    setUser(null);
  }, []);

  return {
    token,
    user,
    isAuthenticated: Boolean(token && user),
    authLoading,
    login,
    signup,
    logout,
  };
}
