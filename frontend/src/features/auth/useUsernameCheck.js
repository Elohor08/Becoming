import { useEffect, useState } from "react";
import { checkUsername } from "./authService";

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
const PATTERN = /^[A-Za-z0-9._]+$/;

/** The same rules the backend applies (backend/app/usernames.py). */
export function usernameProblem(value) {
  const username = value.trim();
  if (username.length < USERNAME_MIN) return `Usernames need at least ${USERNAME_MIN} characters.`;
  if (username.length > USERNAME_MAX) return `Usernames can be up to ${USERNAME_MAX} characters.`;
  if (!PATTERN.test(username)) return "Use only letters, numbers, dots and underscores.";
  return null;
}

/**
 * Checks a username with the backend while the person types (after a short
 * pause). Returns { state, message, suggestions } where state is one of
 * "idle", "checking", "available", "taken", "invalid" or "unknown"
 * ("unknown" means the backend couldn't be asked; sign-up will check again).
 */
export default function useUsernameCheck(username, name, { ignore } = {}) {
  const [result, setResult] = useState({ state: "idle", message: "", suggestions: [] });

  useEffect(() => {
    const value = username.trim();
    if (!value) {
      setResult({ state: "idle", message: "", suggestions: [] });
      return undefined;
    }

    // Your own current username (e.g. while editing your profile) is fine.
    if (ignore && value.toLowerCase() === ignore.toLowerCase()) {
      setResult({ state: "idle", message: "", suggestions: [] });
      return undefined;
    }

    const problem = usernameProblem(value);
    if (problem) {
      setResult({ state: "invalid", message: problem, suggestions: [] });
      return undefined;
    }

    setResult({ state: "checking", message: "", suggestions: [] });
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const data = await checkUsername(value, name, { signal: controller.signal });
        if (!data) {
          setResult({ state: "unknown", message: "", suggestions: [] });
        } else if (data.available) {
          setResult({ state: "available", message: "", suggestions: [] });
        } else {
          setResult({
            state: data.suggestions?.length ? "taken" : "invalid",
            message: data.message || "That username is taken.",
            suggestions: data.suggestions || [],
          });
        }
      } catch {
        // Aborted because the person kept typing.
      }
    }, 400);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // Re-check when the name changes too, since suggestions use it.
  }, [username, name, ignore]);

  return result;
}
