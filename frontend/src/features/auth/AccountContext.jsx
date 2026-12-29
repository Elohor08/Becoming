import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { SESSION_ENDED_EVENT, SUSPENDED_EVENT } from "../../services/api";
import { clearToken, getToken } from "../../services/session";
import { getCurrentUser } from "./authService";

const AccountContext = createContext(null);

// The last account details this device saw, so Becoming still opens signed
// in without a connection (lib/offline.js). Cleared on sign-out.
const SAVED_ME = "becoming_offline_me";

function savedMe() {
  try {
    return JSON.parse(localStorage.getItem(SAVED_ME));
  } catch {
    return null;
  }
}

/**
 * Holds the signed-in person ({ name, username, email, email_verified, onboarded }).
 * `user` is null when signed out, undefined while loading.
 */
export function AccountProvider({ children }) {
  const [user, setUser] = useState(getToken() ? undefined : null);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      return null;
    }
    try {
      const data = await getCurrentUser();
      setUser(data);
      try {
        localStorage.setItem(SAVED_ME, JSON.stringify(data));
      } catch {
        // Storage blocked: offline start just won't work.
      }
      return data;
    } catch (error) {
      if (error.status === 401) {
        clearToken();
        setUser(null);
        return null;
      }
      // Network trouble: keep whatever we had (or what this device saw last)
      // rather than signing them out.
      setUser((current) => current ?? (error.status ? null : savedMe()));
      throw error;
    }
  }, []);

  useEffect(() => {
    if (getToken()) refresh().catch(() => {});
    // Opened offline: check properly once the connection is back.
    const online = () => {
      if (getToken()) refresh().catch(() => {});
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [refresh]);

  // Any request that finds the sign-in has ended signs the person out here,
  // which takes them to the login page.
  useEffect(() => {
    const ended = () => setUser(null);
    // A suspension shows its notice straight away (AccountGate).
    const suspended = () => refresh().catch(() => {});
    window.addEventListener(SESSION_ENDED_EVENT, ended);
    window.addEventListener(SUSPENDED_EVENT, suspended);
    return () => {
      window.removeEventListener(SESSION_ENDED_EVENT, ended);
      window.removeEventListener(SUSPENDED_EVENT, suspended);
    };
  }, [refresh]);

  const signOut = useCallback(() => {
    clearToken();
    setUser(null);
  }, []);

  return (
    <AccountContext.Provider value={{ user, setUser, refresh, signOut }}>{children}</AccountContext.Provider>
  );
}

export function useAccount() {
  const context = useContext(AccountContext);
  if (!context) throw new Error("useAccount must be used inside <AccountProvider>");
  return context;
}

/** Where a person should be sent, given their account state. */
export function homeFor(user) {
  if (!user) return "/login";
  if (!user.email_verified) return "/verify-email";
  if (!user.onboarded) return "/onboarding";
  return "/home";
}
