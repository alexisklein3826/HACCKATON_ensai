import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, tokenStore, type User } from "./api";

type AuthCtx = {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string, displayName: string, email?: string) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
  logout: () => void;
  updateUser: (u: User) => void; // après modification du pseudo / de la photo
};

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!tokenStore.get());
  const qc = useQueryClient();

  useEffect(() => {
    if (!tokenStore.get()) return;
    api.me().then(setUser).catch(() => tokenStore.clear()).finally(() => setLoading(false));
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const r = await api.login(username, password);
    tokenStore.set(r.access_token);
    qc.clear();
    setUser(r.user);
  }, [qc]);

  const register = useCallback(async (username: string, password: string, displayName: string, email?: string) => {
    const r = await api.register(username, password, displayName, email);
    tokenStore.set(r.access_token);
    qc.clear();
    setUser(r.user);
  }, [qc]);

  const loginWithGoogle = useCallback(async (credential: string) => {
    const r = await api.google(credential);
    tokenStore.set(r.access_token);
    qc.clear();
    setUser(r.user);
  }, [qc]);

  const logout = useCallback(() => {
    tokenStore.clear();
    qc.clear();
    setUser(null);
  }, [qc]);

  const updateUser = useCallback((u: User) => {
    setUser(u);
    qc.invalidateQueries({ queryKey: ["groups"] }); // les membres affichés reprennent la nouvelle photo / le pseudo
  }, [qc]);

  return <Ctx.Provider value={{ user, loading, login, register, loginWithGoogle, logout, updateUser }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth hors de AuthProvider");
  return ctx;
}
