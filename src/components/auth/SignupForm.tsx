"use client";

import { signIn } from "next-auth/react";
import { ArrowRight } from "lucide-react";
import { FormEvent, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useRecaptcha } from "@/hooks/useRecaptcha";
import {
  CURRENT_PRIVACY_VERSION,
  CURRENT_TERMS_VERSION,
} from "@/lib/legal-versions";
import type { SignupIntent, SignupSource } from "@/lib/signup-intent";
import { hideAuthTransition, showAuthTransition } from "@/utils/authTransition";
import { startNativeIOSSignIn } from "@/lib/native-ios";

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export type SignupFormProps = {
  onSuccess?: () => void;
  onAuthenticated?: () => Promise<void>;
  allowGoogleAuth?: boolean;
  onSwitchMode?: (mode: "login" | "signup") => void;
  successRedirectUrl?: string;
  signupSource?: SignupSource;
  signupIntent?: SignupIntent;
  variant?: "default" | "inline";
  inlineTone?: "dark" | "light";
  submitLabel?: string;
  googleLabel?: string;
  switchModeLabel?: string;
};

export default function SignupForm({
  onSuccess,
  onAuthenticated,
  allowGoogleAuth = true,
  onSwitchMode,
  successRedirectUrl = "/",
  signupSource,
  signupIntent,
  variant = "default",
  inlineTone = "dark",
  submitLabel = "Create account",
  googleLabel = "Sign up with Google",
  switchModeLabel = "Log in",
}: SignupFormProps) {
  const isInline = variant === "inline";
  const isInlineDark = isInline && inlineTone === "dark";
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [toastOpen, setToastOpen] = useState(false);
  const [toastText, setToastText] = useState("");
  const toastTimerRef = useRef<number | undefined>(undefined);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [legalError, setLegalError] = useState<string | null>(null);
  const { executeRecaptcha, recaptchaConfigured, recaptchaReady, recaptchaError, retryRecaptcha } =
    useRecaptcha();
  const recaptchaBlocked = recaptchaConfigured && !recaptchaReady;
  const textInputClass = cx(
    "w-full rounded-xl border border-border/80 bg-white/85 px-4 py-3 text-sm text-foreground/90 shadow-inner transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--color-primary)]",
    isInlineDark &&
      "!border-white/12 !bg-[#211338] !text-white !shadow-[inset_0_1px_2px_rgba(0,0,0,0.28)] placeholder:!text-white/62 focus-visible:!ring-[#f0d58f]",
  );
  const getPasswordInputClass = (hasError: boolean) =>
    cx(
      "w-full rounded-xl border border-border/80 bg-white/85 px-4 py-3 pr-12 text-sm text-foreground/90 shadow-inner focus:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--color-primary)] transition",
      isInlineDark &&
        "!border-white/12 !bg-[#211338] !text-white !shadow-[inset_0_1px_2px_rgba(0,0,0,0.28)] placeholder:!text-white/62 focus-visible:!ring-[#f0d58f]",
      hasError && "input-error",
    );
  const toggleButtonClass = cx(
    "absolute inset-y-0 right-3 z-10 my-auto flex h-9 w-9 items-center justify-center wedding-icon-button text-muted-foreground/80 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--color-secondary)]",
    isInlineDark &&
      "!border-white/12 !bg-white/[0.08] !text-white/66 hover:!bg-white/[0.12] hover:!text-white",
  );

  const ensureSignupSourceCookie = async () => {
    const response = await fetch("/api/auth/signup-source", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source: signupSource, intent: signupIntent, path: window.location.pathname }),
      credentials: "include",
    });

    if (response.ok) return;

    const data = await response.json().catch(() => ({}));
    throw new Error(data?.error || "Unable to start signup from this page.");
  };

  const ensureLegalAcceptance = async (source: "email_signup" | "google_signup") => {
    if (!agreeTerms) {
      throw new Error(
        "Confirm that you are at least 18 and accept the Terms and Privacy Policy to continue.",
      );
    }
    const response = await fetch("/api/auth/legal-acceptance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ageConfirmed: true,
        termsAccepted: true,
        privacyAcknowledged: true,
        termsVersion: CURRENT_TERMS_VERSION,
        privacyVersion: CURRENT_PRIVACY_VERSION,
        source,
      }),
      credentials: "include",
    });
    if (response.ok) return;
    const data = await response.json().catch(() => ({}));
    throw new Error(data?.error || "Unable to record your legal acceptance.");
  };

  const onEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    setLegalError(null);
    try {
      await ensureLegalAcceptance("email_signup");
      await ensureSignupSourceCookie();

      if (password !== confirmPassword) {
        const err = "Passwords do not match.";
        setMessage(err);
        setToastText(err);
        setToastOpen(true);
        if (toastTimerRef.current !== undefined) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => {
          setToastOpen(false);
          toastTimerRef.current = undefined;
        }, 2800);
        return;
      }

      let recaptchaToken: string | null = null;

      try {
        recaptchaToken = await executeRecaptcha("signup");
      } catch (err) {
        console.error("[SignupForm] reCAPTCHA error:", err);
        const errMsg = "Security verification failed. Please try again.";
        setMessage(errMsg);
        setToastText(errMsg);
        setToastOpen(true);
        if (toastTimerRef.current !== undefined) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => {
          setToastOpen(false);
          toastTimerRef.current = undefined;
        }, 2800);
        return;
      }

      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          firstName,
          lastName,
          password,
          recaptchaToken,
          signupSource,
          signupIntent,
        }),
        credentials: "include",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || data?.ok !== true) {
        const errMsg = data?.error || "Couldn’t confirm signup. Please try again.";
        setMessage(errMsg);
        setToastText(errMsg);
        setToastOpen(true);
        if (toastTimerRef.current !== undefined) window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = window.setTimeout(() => {
          setToastOpen(false);
          toastTimerRef.current = undefined;
        }, 2800);
        return;
      }

      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
        callbackUrl: successRedirectUrl,
      }).catch(() => undefined);
      if (result?.ok && !result.error) {
        if (onAuthenticated) { await onAuthenticated(); return; }
        try {
          localStorage.setItem("welcomeAfterSignup", "1");
        } catch {}
        showAuthTransition("Creating your account...");
        onSuccess?.();
        // Force a full page reload to ensure session is available
        window.location.href = successRedirectUrl;
        return;
      }
      setMessage("Your account was created. Sign in to continue.");
    } catch (err) {
      const errorMessage = err instanceof TypeError
        ? "Couldn’t confirm signup. Check your connection and try again."
        : err instanceof Error ? err.message : "Failed to create account";
      setMessage(errorMessage);
      if (!agreeTerms) setLegalError(errorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  const onGoogleSignUp = async () => {
    if (!allowGoogleAuth) return;
    if (startNativeIOSSignIn({ returnTo: successRedirectUrl, mode: "signup", intent: signupIntent || signupSource })) return;
    setSubmitting(true);
    setMessage(null);
    setLegalError(null);
    try {
      await ensureLegalAcceptance("google_signup");
      await ensureSignupSourceCookie();
      showAuthTransition("Opening Google sign up...");
      await signIn("google", { callbackUrl: successRedirectUrl });
    } catch (err) {
      hideAuthTransition();
      console.error("Google sign-up error:", err);
      const errorMessage = err instanceof Error ? err.message : "Failed to sign up with Google";
      setMessage(errorMessage);
      if (!agreeTerms) setLegalError(errorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <form
        id="email-signup-form"
        name="signup"
        className="space-y-3"
        onSubmit={onEmailSubmit}
        method="post"
        action="#"
      >
        <button
          type="button"
          onClick={onGoogleSignUp}
          hidden={!allowGoogleAuth}
          disabled={submitting}
          className={cx(
            "btn btn-outline w-full justify-center gap-3 whitespace-normal",
            isInlineDark &&
              "!border-white/12 !bg-white/[0.06] !text-white !shadow-[0_12px_28px_rgba(0,0,0,0.2)] hover:!bg-white/[0.1]",
          )}
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 18 18"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M17.64 9.20443C17.64 8.56625 17.5827 7.95262 17.4764 7.36353H9V10.8449H13.8436C13.635 11.9699 13.0009 12.9231 12.0477 13.5613V15.8194H14.9564C16.6582 14.2526 17.64 11.9453 17.64 9.20443Z"
              fill="#4285F4"
            />
            <path
              d="M8.99976 18C11.4298 18 13.467 17.1941 14.9561 15.8195L12.0475 13.5613C11.2416 14.1013 10.2107 14.4204 8.99976 14.4204C6.65567 14.4204 4.67158 12.8372 3.96385 10.71H0.957031V13.0418C2.43794 15.9831 5.48158 18 8.99976 18Z"
              fill="#34A853"
            />
            <path
              d="M3.96409 10.7098C3.78409 10.1698 3.68182 9.59301 3.68182 8.99983C3.68182 8.40664 3.78409 7.82983 3.96409 7.28983V4.95801H0.957273C0.347727 6.17301 0 7.54755 0 8.99983C0 10.4521 0.347727 11.8266 0.957273 13.0416L3.96409 10.7098Z"
              fill="#FBBC05"
            />
            <path
              d="M8.99976 3.57955C10.3211 3.57955 11.5075 4.03364 12.4402 4.92545L15.0216 2.34409C13.4629 0.891818 11.4257 0 8.99976 0C5.48158 0 2.43794 2.01682 0.957031 4.95818L3.96385 7.29C4.67158 5.16273 6.65567 3.57955 8.99976 3.57955Z"
              fill="#EA4335"
            />
          </svg>
          {googleLabel}
        </button>

        <div className="relative my-4 flex items-center gap-3">
          <div className={cx("h-px flex-1 bg-border", isInlineDark && "!bg-white/14")} />
          <span className={cx("text-sm text-muted-foreground", isInlineDark && "!text-white/62")}>
            or
          </span>
          <div className={cx("h-px flex-1 bg-border", isInlineDark && "!bg-white/14")} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <input
            name="firstName"
            type="text"
            autoComplete="given-name"
            className={textInputClass}
            placeholder="First name"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            required
          />
          <input
            name="lastName"
            type="text"
            autoComplete="family-name"
            className={textInputClass}
            placeholder="Last name"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            required
          />
        </div>
        <input
          name="email"
          type="email"
          autoComplete="username"
          className={textInputClass}
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <div className={`relative ${message === "Passwords do not match." ? "input-shake" : ""}`}>
          <input
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            data-form-type="signup"
            className={getPasswordInputClass(message === "Passwords do not match.")}
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            className={toggleButtonClass}
            onClick={() => setShowPassword((v) => !v)}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5 mx-auto"
            >
              {showPassword ? (
                <>
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M5.91444 7.59106C4.3419 9.04124 3.28865 10.7415 2.77052 11.6971C2.66585 11.8902 2.66585 12.1098 2.77052 12.3029C3.28865 13.2585 4.3419 14.9588 5.91444 16.4089C7.48195 17.8545 9.50572 19 12 19C14.4943 19 16.518 17.8545 18.0855 16.4089C19.6581 14.9588 20.7113 13.2585 21.2295 12.3029C21.3341 12.1098 21.3341 11.8902 21.2295 11.6971C20.7113 10.7415 19.6581 9.04124 18.0855 7.59105C16.518 6.1455 14.4943 5 12 5C9.50572 5 7.48195 6.1455 5.91444 7.59106ZM4.55857 6.1208C6.36059 4.45899 8.84581 3 12 3C15.1542 3 17.6394 4.45899 19.4414 6.1208C21.2384 7.77798 22.4152 9.68799 22.9877 10.7438C23.4147 11.5315 23.4147 12.4685 22.9877 13.2562C22.4152 14.312 21.2384 16.222 19.4414 17.8792C17.6394 19.541 15.1542 21 12 21C8.84581 21 6.36059 19.541 4.55857 17.8792C2.76159 16.222 1.58478 14.312 1.01232 13.2562C0.58525 12.4685 0.585249 11.5315 1.01232 10.7438C1.58478 9.688 2.76159 7.77798 4.55857 6.1208ZM12 9.5C10.6193 9.5 9.49999 10.6193 9.49999 12C9.49999 13.3807 10.6193 14.5 12 14.5C13.3807 14.5 14.5 13.3807 14.5 12C14.5 10.6193 13.3807 9.5 12 9.5ZM7.49999 12C7.49999 9.51472 9.51471 7.5 12 7.5C14.4853 7.5 16.5 9.51472 16.5 12C16.5 14.4853 14.4853 16.5 12 16.5C9.51471 16.5 7.49999 14.4853 7.49999 12Z"
                    fill="currentColor"
                  />
                  <path
                    d="M3 3L21 21"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </>
              ) : (
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M5.91444 7.59106C4.3419 9.04124 3.28865 10.7415 2.77052 11.6971C2.66585 11.8902 2.66585 12.1098 2.77052 12.3029C3.28865 13.2585 4.3419 14.9588 5.91444 16.4089C7.48195 17.8545 9.50572 19 12 19C14.4943 19 16.518 17.8545 18.0855 16.4089C19.6581 14.9588 20.7113 13.2585 21.2295 12.3029C21.3341 12.1098 21.3341 11.8902 21.2295 11.6971C20.7113 10.7415 19.6581 9.04124 18.0855 7.59105C16.518 6.1455 14.4943 5 12 5C9.50572 5 7.48195 6.1455 5.91444 7.59106ZM4.55857 6.1208C6.36059 4.45899 8.84581 3 12 3C15.1542 3 17.6394 4.45899 19.4414 6.1208C21.2384 7.77798 22.4152 9.68799 22.9877 10.7438C23.4147 11.5315 23.4147 12.4685 22.9877 13.2562C22.4152 14.312 21.2384 16.222 19.4414 17.8792C17.6394 19.541 15.1542 21 12 21C8.84581 21 6.36059 19.541 4.55857 17.8792C2.76159 16.222 1.58478 14.312 1.01232 13.2562C0.58525 12.4685 0.585249 11.5315 1.01232 10.7438C1.58478 9.688 2.76159 7.77798 4.55857 6.1208ZM12 9.5C10.6193 9.5 9.49999 10.6193 9.49999 12C9.49999 13.3807 10.6193 14.5 12 14.5C13.3807 14.5 14.5 13.3807 14.5 12C14.5 10.6193 13.3807 9.5 12 9.5ZM7.49999 12C7.49999 9.51472 9.51471 7.5 12 7.5C14.4853 7.5 16.5 9.51472 16.5 12C16.5 14.4853 14.4853 16.5 12 16.5C9.51471 16.5 7.49999 14.4853 7.49999 12Z"
                  fill="currentColor"
                />
              )}
            </svg>
          </button>
        </div>
        <div className={`relative ${message === "Passwords do not match." ? "input-shake" : ""}`}>
          <input
            name="confirmPassword"
            type={showConfirmPassword ? "text" : "password"}
            autoComplete="new-password"
            data-form-type="signup"
            className={getPasswordInputClass(message === "Passwords do not match.")}
            placeholder="Confirm password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
          <button
            type="button"
            aria-label={showConfirmPassword ? "Hide password" : "Show password"}
            aria-pressed={showConfirmPassword}
            className={toggleButtonClass}
            onClick={() => setShowConfirmPassword((v) => !v)}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              className="h-5 w-5 mx-auto"
            >
              {showConfirmPassword ? (
                <>
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M5.91444 7.59106C4.3419 9.04124 3.28865 10.7415 2.77052 11.6971C2.66585 11.8902 2.66585 12.1098 2.77052 12.3029C3.28865 13.2585 4.3419 14.9588 5.91444 16.4089C7.48195 17.8545 9.50572 19 12 19C14.4943 19 16.518 17.8545 18.0855 16.4089C19.6581 14.9588 20.7113 13.2585 21.2295 12.3029C21.3341 12.1098 21.3341 11.8902 21.2295 11.6971C20.7113 10.7415 19.6581 9.04124 18.0855 7.59105C16.518 6.1455 14.4943 5 12 5C9.50572 5 7.48195 6.1455 5.91444 7.59106ZM4.55857 6.1208C6.36059 4.45899 8.84581 3 12 3C15.1542 3 17.6394 4.45899 19.4414 6.1208C21.2384 7.77798 22.4152 9.68799 22.9877 10.7438C23.4147 11.5315 23.4147 12.4685 22.9877 13.2562C22.4152 14.312 21.2384 16.222 19.4414 17.8792C17.6394 19.541 15.1542 21 12 21C8.84581 21 6.36059 19.541 4.55857 17.8792C2.76159 16.222 1.58478 14.312 1.01232 13.2562C0.58525 12.4685 0.585249 11.5315 1.01232 10.7438C1.58478 9.688 2.76159 7.77798 4.55857 6.1208ZM12 9.5C10.6193 9.5 9.49999 10.6193 9.49999 12C9.49999 13.3807 10.6193 14.5 12 14.5C13.3807 14.5 14.5 13.3807 14.5 12C14.5 10.6193 13.3807 9.5 12 9.5ZM7.49999 12C7.49999 9.51472 9.51471 7.5 12 7.5C14.4853 7.5 16.5 9.51472 16.5 12C16.5 14.4853 14.4853 16.5 12 16.5C9.51471 16.5 7.49999 14.4853 7.49999 12Z"
                    fill="currentColor"
                  />
                  <path
                    d="M3 3L21 21"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </>
              ) : (
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M5.91444 7.59106C4.3419 9.04124 3.28865 10.7415 2.77052 11.6971C2.66585 11.8902 2.66585 12.1098 2.77052 12.3029C3.28865 13.2585 4.3419 14.9588 5.91444 16.4089C7.48195 17.8545 9.50572 19 12 19C14.4943 19 16.518 17.8545 18.0855 16.4089C19.6581 14.9588 20.7113 13.2585 21.2295 12.3029C21.3341 12.1098 21.3341 11.8902 21.2295 11.6971C20.7113 10.7415 19.6581 9.04124 18.0855 7.59105C16.518 6.1455 14.4943 5 12 5C9.50572 5 7.48195 6.1455 5.91444 7.59106ZM4.55857 6.1208C6.36059 4.45899 8.84581 3 12 3C15.1542 3 17.6394 4.45899 19.4414 6.1208C21.2384 7.77798 22.4152 9.68799 22.9877 10.7438C23.4147 11.5315 23.4147 12.4685 22.9877 13.2562C22.4152 14.312 21.2384 16.222 19.4414 17.8792C17.6394 19.541 15.1542 21 12 21C8.84581 21 6.36059 19.541 4.55857 17.8792C2.76159 16.222 1.58478 14.312 1.01232 13.2562C0.58525 12.4685 0.585249 11.5315 1.01232 10.7438C1.58478 9.688 2.76159 7.77798 4.55857 6.1208ZM12 9.5C10.6193 9.5 9.49999 10.6193 9.49999 12C9.49999 13.3807 10.6193 14.5 12 14.5C13.3807 14.5 14.5 13.3807 14.5 12C14.5 10.6193 13.3807 9.5 12 9.5ZM7.49999 12C7.49999 9.51472 9.51471 7.5 12 7.5C14.4853 7.5 16.5 9.51472 16.5 12C16.5 14.4853 14.4853 16.5 12 16.5C9.51471 16.5 7.49999 14.4853 7.49999 12Z"
                  fill="currentColor"
                />
              )}
            </svg>
          </button>
        </div>
        <label
          htmlFor="signup-legal-acceptance"
          className={cx(
            "flex select-none items-start gap-2 text-sm text-foreground/80",
            isInlineDark && "!text-white/72",
          )}
        >
          <input
            id="signup-legal-acceptance"
            type="checkbox"
            className="mt-0.5 h-4 w-4 rounded border-border text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            aria-describedby="signup-legal-help signup-legal-error"
            checked={agreeTerms}
            onChange={(e) => {
              setAgreeTerms(e.target.checked);
              if (e.target.checked) setLegalError(null);
            }}
            required
          />
          <span id="signup-legal-help">
            I confirm I am at least 18, agree to the{" "}
            <a
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className={cx("text-secondary hover:underline", isInlineDark && "!text-[#f0d58f]")}
            >
              Terms of Use
            </a>
            , and acknowledge the{" "}
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className={cx("text-secondary hover:underline", isInlineDark && "!text-[#f0d58f]")}
            >
              Privacy Policy
            </a>
            .
          </span>
        </label>
        {legalError && (
          <p id="signup-legal-error" role="alert" className="text-sm text-error">
            {legalError}
          </p>
        )}
        {recaptchaBlocked && (
          <div
            role={recaptchaError ? "alert" : "status"}
            className={cx("text-sm text-muted-foreground", isInlineDark && "!text-white/72")}
          >
            {recaptchaError || "Preparing security verification..."}
            {recaptchaError && (
              <button
                type="button"
                onClick={retryRecaptcha}
                className={cx(
                  "ml-2 underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                  isInlineDark && "!text-[#f0d58f]",
                )}
              >
                Retry
              </button>
            )}
          </div>
        )}
        <Button
          type="submit"
          size="lg"
          disabled={submitting || recaptchaBlocked || !agreeTerms}
          className="group w-full !rounded-full whitespace-normal bg-gradient-to-r from-brand to-brand-glow text-primary-foreground shadow-xl shadow-brand/30 hover:opacity-95"
        >
          {submitting ? "Creating..." : submitLabel}
          <ArrowRight className="ml-1 h-4 w-4 transition-transform group-hover:translate-x-0.5" />
        </Button>
        <p className={cx("text-center text-sm text-muted-foreground", isInlineDark && "!text-white/68")}>
          Already have an account?{" "}
          <button
            type="button"
            onClick={() => onSwitchMode?.("login")}
            className={cx("text-secondary hover:underline", isInlineDark && "!text-[#f0d58f]")}
          >
            {switchModeLabel}
          </button>
        </p>
        {message && (
          <p role="status" className={cx("text-sm text-muted-foreground", isInlineDark && "!text-white/72")}>
            {message}
          </p>
        )}
      </form>

      {toastOpen && toastText && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 bottom-6 z-50 transition-all duration-200 ${
            toastOpen ? "opacity-100 translate-y-0" : "opacity-0 translate-y-2 pointer-events-none"
          }`}
          aria-live="polite"
          aria-atomic="true"
        >
          <div className="relative rounded-lg border border-error/50 bg-surface text-foreground shadow-md px-4 py-2 flex items-center gap-3 whitespace-nowrap">
            <div
              className="absolute -top-2 left-6 h-0 w-0 border-l-6 border-r-6 border-b-6 border-transparent"
              style={{ borderBottomColor: "var(--color-surface)" }}
            />
            <span
              className="inline-flex items-center justify-center h-6 w-6 rounded text-white text-sm font-bold select-none"
              style={{ background: "var(--color-warning)" }}
              aria-hidden
            >
              !
            </span>
            <span className="text-sm">{toastText}</span>
          </div>
        </div>
      )}
    </>
  );
}
