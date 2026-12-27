import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { Button, Checkbox, Input } from "../../components/ui";
import { SESSION_ENDED_FLAG } from "../../services/api";
import { setToken } from "../../services/session";
import { homeFor, useAccount } from "./AccountContext";
import AuthLayout, { FormAlert, FormNotice, PasswordToggle } from "./AuthLayout";
import { loginUser } from "./authService";

const MISMATCH = "That email or username and password don't match. Check for typos, or reset your password.";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setUser } = useAccount();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Read the note once, then clear it after the page has shown it, so a later
  // visit to the login page does not repeat the message.
  const [sessionEnded] = useState(() => sessionStorage.getItem(SESSION_ENDED_FLAG) === "1");
  useEffect(() => {
    sessionStorage.removeItem(SESSION_ENDED_FLAG);
  }, []);
  const successMessage = location.state?.message || (sessionEnded ? "Your session ended. Log in again to carry on where you left off." : null);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const data = await loginUser({ identifier, password });

      // Adjust this to match the response returned by your FastAPI backend.
      const token = data.access_token || data.token;

      if (!token) {
        throw new Error("Login succeeded, but no authentication token was returned.");
      }

      // Store the token for subsequent API requests.
      setToken(token, { remember });

      setUser(data.user);

      // Unverified accounts go to "Verify your email", new ones to onboarding.
      const next = homeFor(data.user);
      navigate(next === "/home" && location.state?.from ? location.state.from : next, { replace: true });
    } catch (err) {
      setError(err.status === 401 ? MISMATCH : err.message || "Unable to log in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout title="Welcome back" subtitle="Pick up where you left off.">
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 md:gap-4">
        {successMessage && !error && <FormNotice>{successMessage}</FormNotice>}
        {error && <FormAlert icon={ShieldAlert}>{error}</FormAlert>}

        <Input
          id="login-identifier"
          label="Email or username"
          type="text"
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
        />

        <Input
          id="login-password"
          label="Password"
          labelAside={
            <Link to="/forgot-password" className="hidden text-[13px] font-medium text-coral no-underline hover:underline md:inline">
              Forgot password?
            </Link>
          }
          type={showPassword ? "text" : "password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          required
          trailing={<PasswordToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
        />

        <Link to="/forgot-password" className="self-start text-sm font-medium text-coral no-underline hover:underline md:hidden">
          Forgot password?
        </Link>

        <Checkbox
          className="hidden md:block"
          checked={remember}
          onChange={(event) => setRemember(event.target.checked)}
        >
          Keep me signed in on this device
        </Checkbox>

        <Button type="submit" variant="primary" size="form" fullWidth disabled={loading}>
          {loading ? "Logging in…" : "Log in"}
        </Button>

        <p className="m-0 text-center text-sm text-ink-2">
          <span className="md:hidden">New here? </span>
          <span className="hidden md:inline">New to Becoming? </span>
          <Link to="/signup" className="font-semibold text-coral no-underline hover:underline">
            Create an account
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
