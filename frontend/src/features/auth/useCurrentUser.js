import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { clearToken } from "../../services/session";
import { getCurrentUser } from "./authService";

/** Loads the signed-in person. Sends them to /login if the token has expired. */
export default function useCurrentUser() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getCurrentUser()
      .then((data) => {
        if (!cancelled) setUser(data);
      })
      .catch((error) => {
        if (cancelled) return;
        if (error.status === 401) {
          clearToken();
          navigate("/login", { replace: true, state: { message: "Please log in again to continue." } });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [navigate]);

  return user;
}
