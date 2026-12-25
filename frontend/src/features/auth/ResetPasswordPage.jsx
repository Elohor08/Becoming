import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { LockKeyhole } from "lucide-react";
import { Button, Input } from "../../components/ui";
import { useAccount } from "./AccountContext";
import { AuthCard, CardText, FormAlert, PasswordToggle } from "./AuthLayout";
import { resetPassword } from "./authService";

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const navigate = useNavigate();
  const { signOut } = useAccount();

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(!token);
  const [loading, setLoading] = useState(false);

  const errors = {
    password: password.length < 8 ? "Your password needs at least 8 characters." : null,
    confirm: confirm !== password ? "Your passwords don't match." : null,
  };

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitted(true);
    setError("");
    if (errors.password || errors.confirm) return;
    setLoading(true);
    try {
      await resetPassword(token, password);
      // Every old session has been signed out by the backend; clear ours too.
      signOut();
      navigate("/login", { replace: true, state: { message: "Your password has been updated. Log in with your new password." } });
    } catch (err) {
      if (err.status === 400) setExpired(true);
      else setError(err.message || "We couldn't update your password. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (expired) {
    return (
      <AuthCard icon={LockKeyhole} title="This link has expired">
        <CardText>Reset links work once and expire after 30 minutes. Ask for a new one and use it straight away.</CardText>
        <Button to="/forgot-password" variant="primary" size="form" fullWidth>
          Send a new link
        </Button>
        <Link to="/login" className="text-center text-sm font-semibold text-coral no-underline hover:underline">
          Back to log in
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Choose a new password">
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
        {error && <FormAlert>{error}</FormAlert>}
        <Input
          id="reset-password"
          label="New password"
          type={show ? "text" : "password"}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="new-password"
          hint="At least 8 characters"
          error={submitted ? errors.password : null}
          trailing={<PasswordToggle visible={show} onToggle={() => setShow((v) => !v)} />}
        />
        <Input
          id="reset-confirm"
          label="Confirm new password"
          type={show ? "text" : "password"}
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          autoComplete="new-password"
          error={submitted ? errors.confirm : null}
        />
        <Button type="submit" variant="primary" size="form" fullWidth disabled={loading}>
          {loading ? "Updating…" : "Update password"}
        </Button>
      </form>
    </AuthCard>
  );
}
