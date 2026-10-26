import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { loginUser } from "./authService";

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const successMessage = location.state?.message;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const data = await loginUser({ email, password });

      // Adjust this to match the response returned by your FastAPI backend.
      const token = data.access_token || data.token;

      if (!token) {
        throw new Error(
          "Login succeeded, but no authentication token was returned."
        );
      }

      // Store the token for subsequent API requests.
      localStorage.setItem("becoming_token", token);

      navigate("/dashboard", { replace: true });
    } catch (err) {
      setError(err.message || "Unable to log in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fbf9f7] px-5 py-10 font-sans text-[#1d1916]">
      <div className="w-full max-w-[336px]">
        <header className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[#211c18] text-xl font-semibold text-white">
            B
          </div>

          <h1 className="text-[22px] font-semibold tracking-[-0.7px]">
            Welcome back
          </h1>

          <p className="mt-1 text-xs text-[#857b72]">
            Log in to continue your journey
          </p>
        </header>

        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-[#e6dfd8] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
        >
          {successMessage && (
            <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-xs text-green-700">
              {successMessage}
            </p>
          )}

          <div className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-2 block text-[11px] font-medium"
              >
                Email
              </label>

              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                required
                className="h-[38px] w-full rounded-md border border-[#e5ded6] bg-white px-3 text-xs outline-none transition placeholder:text-[#a59b91] focus:border-[#39322c]"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="text-[11px] font-medium"
                >
                  Password
                </label>
              </div>

              <div className="flex h-[38px] items-center rounded-md border border-[#e5ded6] bg-white px-3 transition focus-within:border-[#39322c]">
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-[#a59b91]"
                />

                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="ml-2 text-[10px] text-[#77706a] hover:text-black"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="mt-5 h-[37px] w-full rounded-md bg-[#211c18] text-[11px] font-medium text-white transition hover:bg-[#39312b] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Logging in..." : "Log in"}
          </button>
        </form>

        <p className="mt-5 text-center text-[11px] text-[#857b72]">
          Don't have an account?{" "}
          <Link
            to="/signup"
            className="font-medium text-[#211c18] hover:underline"
          >
            Create account
          </Link>
        </p>
      </div>
    </main>
  );
}