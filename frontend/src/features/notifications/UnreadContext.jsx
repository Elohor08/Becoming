import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { getUnreadCount } from "./notificationService";
import { getMessageUnread } from "../messages/messageService";
import { startLive, useLive } from "../../lib/live";

const UnreadContext = createContext({ count: 0, messages: 0, refresh: () => {}, setCount: () => {}, setMessages: () => {} });

const EVERY = 30_000;

/**
 * Unread counts for the bell and the message icon. Checked when you move
 * between pages, every 30 seconds while the tab is open, and when you come
 * back to the tab. The message count also updates the moment a message
 * arrives over the live connection, which this opens (lib/live.js).
 */
export function UnreadProvider({ children }) {
  const [count, setCount] = useState(0);
  const [messages, setMessages] = useState(0);
  const { pathname } = useLocation();

  const refresh = useCallback(() => {
    if (document.visibilityState === "hidden") return;
    getUnreadCount()
      .then((data) => setCount(data.count))
      .catch(() => {});
    getMessageUnread()
      .then((data) => setMessages(data.count))
      .catch(() => {});
  }, []);

  useEffect(refresh, [pathname, refresh]);
  useEffect(startLive, []);
  useLive((event) => {
    if (event.type === "inbox" || event.type === "ready") {
      getMessageUnread()
        .then((data) => setMessages(data.count))
        .catch(() => {});
    }
  });
  useEffect(() => {
    const timer = setInterval(refresh, EVERY);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [refresh]);

  return <UnreadContext.Provider value={{ count, messages, refresh, setCount, setMessages }}>{children}</UnreadContext.Provider>;
}

export const useUnread = () => useContext(UnreadContext);
