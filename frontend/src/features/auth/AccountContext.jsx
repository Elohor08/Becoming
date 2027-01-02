import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiRequest, SESSION_ENDED_EVENT, SUSPENDED_EVENT } from "../../services/api";
import { clearToken, getToken, setToken } from "../../services/session";

// Sign-ins last 14 days (Step 60). Once a day, someone using the app gets a
// fresh one, so they're never logged out while active.
const RENEW_AFTER_MS = 24 * 60 * 60 * 1000;

function issuedAt(token) {
  try {
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return (payload.iat || 0) * 1000;
  } catch {
    return 0;
  }
}

async function renewIfOld() {
  const token = getToken();
  if (!token || Date.now() - issuedAt(token) < RENEW_AFTER_MS) return;
  const remember = Boolean(localStorage.getItem("becoming_token"));
  try {
    const result = await apiRequest("/auth/refresh", { method: "POST" });
    // Only if nobody signed out or in meanwhile.
    if (getToken() === token) setToken(result.access_token, { remember });
  } catch {
    // Keep the current one; it still works until it runs out.
  }
}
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
      renewIfOld();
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
