import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { registerUser } from "./authService";

function UserPlusIcon() {
  return (
    <svg
      width="23"
      height="23"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
      <circle cx="10" cy="7" r="4" />
      <path d="M19 8v6M16 11h6" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  visible,
  onToggle,
  autoComplete,
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-[11px] font-medium text-[#211d1a]"
      >
        {label}
      </label>

      <div className="flex h-[38px] items-center rounded-md border border-[#e5ded6] bg-white px-2.5 transition focus-within:border-[#39322c]">
        <span className="mr-2 text-[#8c837b]">
          <LockIcon />
        </span>

        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          required
          minLength={8}
          className="min-w-0 flex-1 bg-transparent text-xs text-[#211d1a] outline-none placeholder:text-[#a59b91]"
          placeholder="At least 8 characters"
        />

        <button
          type="button"
          onClick={onToggle}
          className="ml-2 text-[10px] text-[#77706a] hover:text-black"
          aria-label={visible ? "Hide password" : "Show password"}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}

export default function SignupPage() {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Your password must be at least 8 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Your passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      await registerUser({ email, password });

      // Registration succeeded. Continue to the login page.
      navigate("/login", {
        replace: true,
        state: { message: "Your account has been created. Please log in." },
      });
    } catch (err) {
      setError(err.message || "We couldn't create your account.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#fbf9f7] px-5 py-10 font-sans text-[#1d1916]">
      <div className="w-full max-w-[336px]">
        <header className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3 flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[#211c18] text-white">
            <UserPlusIcon />
          </div>

          <h1 className="text-[22px] font-semibold tracking-[-0.7px]">
            Create your account
          </h1>

          <p className="mt-1 text-xs text-[#857b72]">
            Sign up to get started
          </p>
        </header>

        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-[#e6dfd8] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
        >
          <div className="mb-6">
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[#e7e0d9]" />
              <span className="text-[10px] text-[#887e75]">
                Your details
              </span>
              <div className="h-px flex-1 bg-[#e7e0d9]" />
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label
                htmlFor="signup-email"
                className="mb-2 block text-[11px] font-medium"
              >
                Email
              </label>

              <div className="flex h-[38px] items-center rounded-md border border-[#e5ded6] bg-white px-2.5 transition focus-within:border-[#39322c]">
                <span className="mr-2 text-[#8c837b]">
                  <MailIcon />
                </span>

                <input
                  id="signup-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                  className="w-full bg-transparent text-xs outline-none placeholder:text-[#a59b91]"
                />
              </div>
            </div>

            <PasswordField
              id="signup-password"
              label="Password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              visible={showPassword}
              onToggle={() => setShowPassword((value) => !value)}
              autoComplete="new-password"
            />

            <PasswordField
              id="confirm-password"
              label="Confirm Password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              visible={showConfirmPassword}
              onToggle={() =>
                setShowConfirmPassword((value) => !value)
              }
              autoComplete="new-password"
            />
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
            className="mt-3 h-[37px] w-full rounded-md bg-[#211c18] text-[11px] font-medium text-white transition hover:bg-[#39312b] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "Creating account..." : "Create account"}
          </button>
        </form>

        <p className="mt-5 text-center text-[11px] text-[#857b72]">
          Already have an account?{" "}
          <Link
            to="/login"
            className="font-medium text-[#211c18] hover:underline"
          >
            Log in
          </Link>
        </p>
      </div>
    </main>
  );
}