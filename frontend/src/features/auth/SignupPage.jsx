import { useEffect, useState } from "react";
import { trackVisit } from "../../lib/visits";
import { MIN_AGE } from "../legal/content";
import { INVITE_KEY } from "../invites/InvitePage";
import { Link, useNavigate } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import { Button, Checkbox, Input } from "../../components/ui";
import AuthLayout, { FormAlert, PasswordToggle } from "./AuthLayout";
import { setToken } from "../../services/session";
import { useAccount } from "./AccountContext";
import { checkUsername, registerUser } from "./authService";
import useUsernameCheck, { USERNAME_MAX } from "./useUsernameCheck";

// Form order, used to move focus to the first field that needs attention.
const FIELD_IDS = {
  name: "signup-name",
  username: "signup-username",
  email: "signup-email",
  birthDate: "signup-birth",
  password: "signup-password",
  confirmPassword: "signup-confirm-password",
  agreed: "signup-terms",
};

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** The same checks the server makes (app/services/age.py). */
function birthProblem(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Enter your date of birth.";
  const today = todayIso();
  if (value > today) return "Your date of birth can't be in the future.";
  const [y, m, d] = value.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  const age = ty - y - (tm < m || (tm === m && td < d) ? 1 : 0);
  if (age >= 120) return "Check the year of your date of birth.";
  if (age < MIN_AGE) return `You need to be ${MIN_AGE} or older to join Becoming. We'd love to see you when you are.`;
  return null;
}

const linkClass ="font-semibold text-coral no-underline hover:underline";

/** "That username is taken. Try a or b." with each suggestion as a button that fills it in. */
function TakenMessage({ suggestions, onPick }) {
  return (
    <>
      That username is taken.{" "}
      {suggestions.length > 0 && (
        <>
          Try{" "}
          {suggestions.map((suggestion, index) => (
            <span key={suggestion}>
              {index > 0 && " or "}
              <button type="button" onClick={() => onPick(suggestion)} className="font-semibold underline underline-offset-2">
                {suggestion}
              </button>
            </span>
          ))}
          .
        </>
      )}
    </>
  );
}

export default function SignupPage() {
  const navigate = useNavigate();
  const { setUser } = useAccount();

  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const usernameCheck = useUsernameCheck(username, name);
  useEffect(() => trackVisit("signup_open"), []);
  const [takenOnSubmit, setTakenOnSubmit] = useState(null);

  const show = (field) => submitted || touched[field];
  const touch = (field) => () => setTouched((current) => ({ ...current, [field]: true }));

  // Field errors appear only after the person has left the field or tried to submit.
  const errors = {
    name: name.trim().length < 2 ? "Please enter your full name." : null,
    username:
      !username.trim()
        ? "Choose a username for your profile address."
        : usernameCheck.state === "invalid"
          ? usernameCheck.message
          : null,
    email: !/^\S+@\S+\.\S+$/.test(email.trim()) ? "Enter an email address like name@example.com." : null,
    birthDate: birthProblem(birthDate),
    password: password.length < 8 ? "Your password needs at least 8 characters." : null,
    confirmPassword: confirmPassword !== password ? "Your passwords don't match." : null,
    agreed: !agreed ? "Please confirm your age and agree to the Terms and Community guidelines to continue." : null,
  };

  const usernameTaken =
    usernameCheck.state === "taken"
      ? usernameCheck.suggestions
      : takenOnSubmit && takenOnSubmit.username === username.trim()
        ? takenOnSubmit.suggestions
        : null;

  function pickUsername(suggestion) {
    setUsername(suggestion);
    setTakenOnSubmit(null);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    setServerErrors({});

    const invalidFields = Object.keys(FIELD_IDS).filter(
      (field) => errors[field] || (field === "username" && usernameTaken)
    );
    if (invalidFields.length > 0) {
      document.getElementById(FIELD_IDS[invalidFields[0]])?.focus();
      return;
    }

    setLoading(true);

    try {
      // From an invite link (/join/<username>), remembered on this device.
      const invitedBy = localStorage.getItem(INVITE_KEY);
      const data = await registerUser({ name, username, email, password, birthDate, invitedBy });
      localStorage.removeItem(INVITE_KEY);

      // Signed in straight away, but the account stays locked until the
      // emailed link is clicked ("Verify your email").
      setToken(data.access_token, { remember: true });
      setUser(data.user);
      // Tell the next screen if the email didn't go, so it can say so.
      navigate("/verify-email", { replace: true, state: { emailFailed: data.email_sent === false } });
    } catch (err) {
      const message = err.message || "We couldn't create your account.";
      if (err.status === 409 && /username/i.test(message)) {
        const check = await checkUsername(username, name);
        setTakenOnSubmit({ username: username.trim(), suggestions: check?.suggestions ?? [] });
      } else if (err.status === 409 && /email/i.test(message)) {
        setServerErrors({ email: "An account with this email already exists." });
      } else if (err.status === 422 && /birth|or older/i.test(message)) {
        setServerErrors({ birthDate: message });
        document.getElementById("signup-birth")?.focus();
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }

  const usernameError = usernameTaken ? (
    <TakenMessage suggestions={usernameTaken} onPick={pickUsername} />
  ) : show("username") || (usernameCheck.state === "invalid" && username.trim().length >= 3) ? (
    errors.username
  ) : null;

  const usernameHint =
    usernameCheck.state === "available"
      ? `@${username.trim()} is available.`
      : usernameCheck.state === "checking"
        ? "Checking…"
        : "Letters, numbers, dots and underscores.";

  return (
    <AuthLayout title="Create your account" subtitle="Start becoming who you set out to be.">
      <form onSubmit={handleSubmit} onInput={() => trackVisit("signup_start")} noValidate className="flex flex-col gap-3.5 md:gap-4">
        {error && <FormAlert icon={ShieldAlert}>{error}</FormAlert>}

        <Input
          id="signup-name"
          label="Full name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={touch("name")}
          autoComplete="name"
          maxLength={80}
          required
          error={show("name") ? errors.name : null}
        />

        <Input
          id="signup-username"
          label="Username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          onBlur={touch("username")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={USERNAME_MAX}
          required
          hint={usernameHint}
          error={usernameError}
        />

        <Input
          id="signup-email"
          label="Email address"
          type="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setServerErrors((current) => ({ ...current, email: null }));
          }}
          onBlur={touch("email")}
          autoComplete="email"
          required
          error={serverErrors.email ?? (show("email") ? errors.email : null)}
        />

        <Input
          id="signup-birth"
          label="Date of birth"
          type="date"
          value={birthDate}
          max={todayIso()}
          onChange={(event) => {
            setBirthDate(event.target.value);
            setServerErrors((current) => ({ ...current, birthDate: null }));
          }}
          onBlur={touch("birthDate")}
          autoComplete="bday"
          required
          hint="Private. Never shown on your profile; it helps keep younger members safe."
          error={serverErrors.birthDate ?? (show("birthDate") ? errors.birthDate : null)}
        />

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 md:gap-3">
          <Input
            id="signup-password"
            label="Password"
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            onBlur={touch("password")}
            autoComplete="new-password"
            required
            hint="At least 8 characters"
            error={show("password") ? errors.password : null}
            trailing={<PasswordToggle visible={showPassword} onToggle={() => setShowPassword((v) => !v)} />}
          />
          <Input
            id="signup-confirm-password"
            label="Confirm password"
            type={showConfirmPassword ? "text" : "password"}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            onBlur={touch("confirmPassword")}
            autoComplete="new-password"
            required
            error={submitted || (touched.confirmPassword && confirmPassword) ? errors.confirmPassword : null}
            trailing={
              <PasswordToggle visible={showConfirmPassword} onToggle={() => setShowConfirmPassword((v) => !v)} />
            }
          />
        </div>

        <Checkbox
          id="signup-terms"
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
          required
          error={submitted ? errors.agreed : null}
        >
          I&rsquo;m {MIN_AGE} or older and agree to the{" "}
          <Link to="/terms" target="_blank" rel="noopener" className={linkClass + " font-normal"}>
            Terms
          </Link>{" "}
          and{" "}
          <Link to="/guidelines" target="_blank" rel="noopener" className={linkClass + " font-normal"}>
            <span className="hidden md:inline">Community guidelines</span>
            <span className="md:hidden">Guidelines</span>
          </Link>
        </Checkbox>

        <Button type="submit" variant="primary" size="form" fullWidth disabled={loading}>
          {loading ? "Creating your account…" : "Create account"}
        </Button>

        <p className="m-0 text-center text-sm text-ink-2">
          <span className="md:hidden">Have an account? </span>
          <span className="hidden md:inline">Already have an account? </span>
          <Link to="/login" className={linkClass}>
            Log in
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}
