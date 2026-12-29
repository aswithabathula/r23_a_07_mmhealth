import { useState } from "react";
import { IconActivity } from "../components/Icons";
import { NoticeBanner } from "../components/Layout";

const MODES = [
  { id: "signin", label: "Sign in" },
  { id: "register", label: "Register" },
  { id: "reset", label: "Reset password" },
];

export function LoginPage({ onLogin, onRegister, onResetPassword, authNotice }) {
  const [mode, setMode] = useState("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function switchMode(nextMode) {
    setMode(nextMode);
    setError("");
    setSuccess("");
    setPassword("");
    setConfirmPassword("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSuccess("");

    const trimmedUser = username.trim();
    if (!trimmedUser) {
      setError("Please enter your user name.");
      return;
    }

    if (mode === "signin") {
      if (!password) {
        setError("Please enter your password.");
        return;
      }
      setSubmitting(true);
      try {
        await onLogin(trimmedUser, password);
      } catch (err) {
        setError(err.message || "Unable to sign in.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === "register") {
      if (trimmedUser.length < 3) {
        setError("User name must have at least 3 characters.");
        return;
      }
      if (password.length < 8) {
        setError("Password must have at least 8 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
      setSubmitting(true);
      try {
        await onRegister(trimmedUser, password);
      } catch (err) {
        setError(err.message || "Unable to create account.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // mode === "reset"
    if (password.length < 8) {
      setError("New password must have at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await onResetPassword(trimmedUser, password);
      setMode("signin");
      setPassword("");
      setConfirmPassword("");
      setSuccess(res?.message || "Password updated. You can now sign in.");
    } catch (err) {
      setError(err.message || "Unable to reset password.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-notice-wrap">
        <NoticeBanner />
      </div>

      <div className="login-card">
        <div className="login-header">
          <div className="brand-mark brand-mark-lg">
            <IconActivity size={26} />
          </div>
          <h1>Clinical Evidence Assistant</h1>
          <p className="subtitle">
            Multimodal decision support for chest X-ray review
          </p>
        </div>

        <div className="auth-tabs" role="tablist" aria-label="Authentication mode">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              className={`auth-tab ${mode === m.id ? "active" : ""}`}
              onClick={() => switchMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>

        {authNotice && (
          <div className="alert alert-warning" role="alert">
            {authNotice}
          </div>
        )}

        {success && (
          <div className="alert alert-success" role="status">
            {success}
          </div>
        )}

        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="stack-md">
          <div className="field">
            <label htmlFor="auth-username">User name</label>
            <input
              id="auth-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={
                mode === "register" ? "Choose a user name (3+ chars)" : "e.g. doctor"
              }
              autoComplete="username"
              autoFocus
            />
          </div>

          <div className="field">
            <div className="field-label-row">
              <label htmlFor="auth-password">
                {mode === "reset" ? "New password" : "Password"}
              </label>
              <button
                type="button"
                className="link-btn"
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            <input
              id="auth-password"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                mode === "signin" ? "Enter password" : "Minimum 8 characters"
              }
              autoComplete={
                mode === "signin" ? "current-password" : "new-password"
              }
            />
          </div>

          {(mode === "register" || mode === "reset") && (
            <div className="field">
              <label htmlFor="auth-confirm-password">Confirm password</label>
              <input
                id="auth-confirm-password"
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                autoComplete="new-password"
              />
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={submitting}
          >
            {submitting ? (
              <>
                <span className="spinner spinner-light" />
                {mode === "signin"
                  ? "Signing in…"
                  : mode === "register"
                  ? "Creating account…"
                  : "Updating password…"}
              </>
            ) : mode === "signin" ? (
              "Sign in"
            ) : mode === "register" ? (
              "Create doctor account"
            ) : (
              "Update password"
            )}
          </button>
        </form>

        {mode === "signin" && (
          <div className="auth-footer-links">
            <button
              type="button"
              className="link-btn"
              onClick={() => switchMode("reset")}
            >
              Forgot or change password?
            </button>
            <button
              type="button"
              className="link-btn"
              onClick={() => switchMode("register")}
            >
              New here? Register
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
