import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { getUnreadCount } from "./notificationService";

const UnreadContext = createContext({ count: 0, refresh: () => {}, setCount: () => {} });

const EVERY = 60_000;

/**
 * The bell's unread count. Checked when you move between pages, every
 * minute while the tab is open, and when you come back to the tab.
 */
export function UnreadProvider({ children }) {
  const [count, setCount] = useState(0);
  const { pathname } = useLocation();

  const refresh = useCallback(() => {
    if (document.visibilityState === "hidden") return;
    getUnreadCount()
      .then((data) => setCount(data.count))
      .catch(() => {});
  }, []);

  useEffect(refresh, [pathname, refresh]);
  useEffect(() => {
    const timer = setInterval(refresh, EVERY);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh]);

  return <UnreadContext.Provider value={{ count, refresh, setCount }}>{children}</UnreadContext.Provider>;
}

export const useUnread = () => useContext(UnreadContext);
