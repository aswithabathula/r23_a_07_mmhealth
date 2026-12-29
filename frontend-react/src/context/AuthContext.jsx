import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, clearImageCache, setUnauthorizedHandler } from "../api";

const STORAGE_KEY = "mmhealth_session";
const AuthContext = createContext(null);

function loadStoredSession() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.token && parsed.username && parsed.role) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(loadStoredSession);
  const [checking, setChecking] = useState(() => Boolean(loadStoredSession()));
  const [authNotice, setAuthNotice] = useState("");

  const logout = useCallback((notice = "") => {
    clearImageCache();
    setSession(null);
    setAuthNotice(notice);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((msg) => logout(msg));
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    const stored = loadStoredSession();
    if (!stored) {
      setChecking(false);
      return;
    }
    let cancelled = false;
    api
      .me(stored.token)
      .then((profile) => {
        if (cancelled) return;
        const next = { token: stored.token, username: profile.username, role: profile.role };
        setSession(next);
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
      })
      .catch((err) => {
        if (cancelled) return;
        // Keep session if the backend is simply unreachable so the user sees a clear connection error.
        if (err.status === 401) {
          logout("Your session ended. Please log in again.");
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [logout]);

  const saveSession = useCallback((data) => {
    const next = { token: data.token, username: data.username, role: data.role };
    setAuthNotice("");
    setSession(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  }, []);

  const login = useCallback(
    async (username, password) => {
      const data = await api.login(username.trim(), password);
      return saveSession(data);
    },
    [saveSession]
  );

  const register = useCallback(
    async (username, password) => {
      const data = await api.register(username.trim(), password);
      return saveSession(data);
    },
    [saveSession]
  );

  const resetPassword = useCallback(async (username, newPassword) => {
    return api.resetPassword(username.trim(), newPassword);
  }, []);

  const clearAuthNotice = useCallback(() => setAuthNotice(""), []);

  return (
    <AuthContext.Provider
      value={{
        session,
        checking,
        authNotice,
        login,
        register,
        resetPassword,
        logout,
        clearAuthNotice,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
