"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import useSWR, { useSWRConfig } from "swr";
import { ApiError, api, authApi } from "./api";
import type { Role, User } from "./types";

export interface RegisterInput {
  username?: string;
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  phone: string;
}

interface SessionValue {
  user: User | null;
  /** True until the first answer about who is signed in has arrived. */
  loading: boolean;
  login: (username: string, password: string, remember?: boolean) => Promise<User>;
  register: (input: RegisterInput) => Promise<User>;
  loginWithGoogle: (credential: string) => Promise<User>;
  loginWithPhone: (phone: string, code: string) => Promise<User>;
  logout: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

async function fetchSession(): Promise<User | null> {
  try {
    return await api<User>("auth/me");
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const { mutate: clearEverything } = useSWRConfig();
  const { data, isLoading, mutate } = useSWR<User | null>("session", fetchSession, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    shouldRetryOnError: false,
  });

  const login = useCallback(
    async (username: string, password: string, remember = true) => {
      const user = await authApi<User>("login", { username, password, remember });
      await mutate(user, { revalidate: false });
      return user;
    },
    [mutate],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      const user = await authApi<User>("register", input);
      await mutate(user, { revalidate: false });
      return user;
    },
    [mutate],
  );

  const loginWithGoogle = useCallback(
    async (credential: string) => {
      const user = await authApi<User>("google", { credential });
      await mutate(user, { revalidate: false });
      return user;
    },
    [mutate],
  );

  const loginWithPhone = useCallback(
    async (phone: string, code: string) => {
      const user = await authApi<User>("phone/verify", { phone, code });
      await mutate(user, { revalidate: false });
      return user;
    },
    [mutate],
  );

  const logout = useCallback(async () => {
    await authApi("logout");
    // Forget everything fetched for the previous person, then record that nobody is signed in.
    await clearEverything(() => true, undefined, { revalidate: false });
    await mutate(null, { revalidate: false });
  }, [clearEverything, mutate]);

  const value = useMemo<SessionValue>(
    () => ({ user: data ?? null, loading: isLoading, login, register, loginWithGoogle, loginWithPhone, logout }),
    [data, isLoading, login, register, loginWithGoogle, loginWithPhone, logout],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside <SessionProvider>.");
  return value;
}

export const TEAM_ROLES: Role[] = ["admin", "manager", "staff"];
export const MANAGER_ROLES: Role[] = ["admin", "manager"];

export function hasRole(user: User | null, roles: Role[]): boolean {
  return !!user && roles.includes(user.role);
}
