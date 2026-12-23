"use client";

import { useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowLeft, Eye, EyeOff, LogIn, Mail, Smartphone, X } from "lucide-react";

const subscribeReady = () => () => {};
type View = "signin" | "forgot" | "signup";
type Channel = "email" | "mobile";

function BrandPanel() {
  const blocks = [
    [-36, 58, 106], [78, 30, 136], [222, 65, 136], [-58, 132, 106],
    [62, 118, 158], [230, 152, 140], [-10, 214, 128], [130, 236, 170],
    [312, 236, 120], [-58, 326, 160], [114, 340, 172], [298, 350, 132],
    [-6, 448, 174], [180, 452, 166], [-96, 570, 178], [94, 570, 174],
    [280, 576, 164],
  ];
  return <aside className="auth-brand-panel" aria-label="Arixa">
    <div className="auth-brand"><span>Arixa</span><small>FROM IDEAS TO IMPACT</small></div>
    <p>Beauty, Wellness and Fitness<br/>management platform</p>
    <svg className="auth-brand-art" viewBox="0 0 350 720" fill="none" aria-hidden="true">
      {blocks.map(([x, y, width], index) => {
        const depth = width * .3, height = 32;
        return <g key={index} transform={`translate(${x} ${y})`}>
          <path fill="#192532" stroke="none" d={`M0 ${depth} ${width / 2} 0 ${width} ${depth}V${depth + height}L${width / 2} ${depth * 2 + height} 0 ${depth + height}Z`}/>
          <path d={`M0 ${depth} ${width / 2} 0 ${width} ${depth} ${width / 2} ${depth * 2}Z`}/>
          <path d={`M0 ${depth}V${depth + height}L${width / 2} ${depth * 2 + height} ${width} ${depth + height}V${depth}M${width / 2} ${depth * 2}V${depth * 2 + height}`}/>
        </g>;
      })}
    </svg>
  </aside>;
}

function PhoneField({ id = "login-mobile" }: { id?: string }) {
  return <span className="auth-phone-field">
    <span className="auth-country" aria-label="India country code +91"><svg viewBox="0 0 24 16" aria-hidden="true"><path fill="#ff9933" d="M0 0h24v5.33H0z"/><path fill="#fff" d="M0 5.33h24v5.34H0z"/><path fill="#138808" d="M0 10.67h24V16H0z"/><circle cx="12" cy="8" r="2" fill="none" stroke="#000080" strokeWidth=".7"/></svg>+91</span>
    <input id={id} name="mobile" type="tel" inputMode="tel" autoComplete="tel-national" placeholder="074104 10123" pattern="[0-9 ]{10,16}" maxLength={16} required aria-label="Mobile number"/>
  </span>;
}

function validMobile(value: string) {
  let digits = value.replace(/[ ()+-]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9][0-9]{9}$/.test(digits);
}

export default function Login() {
  const ready = useSyncExternalStore(subscribeReady, () => true, () => false);
  const [view, setView] = useState<View>("signin");
  const [channel, setChannel] = useState<Channel>("email");
  const [mode, setMode] = useState<"owner" | "staff">("owner");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [signupPasswordVisible, setSignupPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showPolicy, setShowPolicy] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const policyTrigger = useRef<HTMLButtonElement>(null);

  function closePolicy() {
    setShowPolicy(false);
    requestAnimationFrame(() => policyTrigger.current?.focus());
  }

  function navigate(nextView: View, nextMode = mode) {
    if (busy) return;
    setView(nextView); setMode(nextMode); setError(""); setPassword("");
    setPasswordVisible(false); setSignupPasswordVisible(false);
    if (nextMode === "staff") setChannel("email");
    requestAnimationFrame(() => { title.current?.focus(); window.scrollTo({ top: 0 }); });
  }

  function chooseChannel(next: Channel) {
    if (busy) return;
    setChannel(next); setError(""); setPassword(""); setPasswordVisible(false);
  }

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !ready) return;
    if (channel === "mobile") {
      if (!validMobile(String(new FormData(event.currentTarget).get("mobile") || ""))) {
        setError("Enter a valid Indian mobile number."); return;
      }
      setError("Mobile OTP sign-in is not connected. No OTP was sent. Please use Email to sign in.");
      return;
    }
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/session", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, mode }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "The sign-in service is unavailable. Please try again.");
      if (!result?.ok) throw new Error("The server could not confirm sign-in. Please try again.");
      const destination = new URL(result.redirect || "/dashboard", window.location.origin);
      if (destination.origin !== window.location.origin) throw new Error("The server returned an invalid sign-in destination.");
      window.location.replace(destination.href);
    } catch (failure) {
      setError(failure instanceof TypeError ? "Could not reach the sign-in server. Check your connection and try again." : failure instanceof Error ? failure.message : "Could not sign in.");
      setBusy(false);
    }
  }

  function recover(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("recovery") as HTMLInputElement;
    const contact = input.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact) && !validMobile(contact)) {
      setError("Enter a valid email address or mobile number."); return;
    }
    setError("Password recovery is not connected. No OTP was sent and no password was changed. Contact your business administrator.");
  }

  function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (!String(values.get("firstName") || "").trim() || !String(values.get("lastName") || "").trim()) {
      setError("Enter your first and last name."); return;
    }
    if (!validMobile(String(values.get("mobile") || ""))) {
      setError("Enter a valid Indian mobile number."); return;
    }
    if (values.get("signupPassword") !== values.get("confirmPassword")) {
      setError("Passwords do not match."); return;
    }
    setError("Self-service registration is not connected. No account was created. Ask your administrator to set up your account.");
  }

  const alert = error && <p className="auth-error" role="alert">{error}</p>;
  return <main className="auth-page">
    <div className={`auth-shell auth-view-${view}`}>
      <BrandPanel/>
      <section className="auth-content" aria-labelledby="auth-title">
        <header className={`auth-heading${view === "forgot" ? " auth-recovery-heading" : ""}`}>
          {view === "forgot" && <button type="button" className="auth-back" aria-label="Back to sign in" onClick={() => navigate("signin")}><ArrowLeft size={26}/></button>}
          <h1 id="auth-title" ref={title} tabIndex={-1}>{view === "forgot" ? "Forgot Password" : view === "signup" ? "Create your new account" : mode === "staff" ? "Staff Login" : "Sign In"}</h1>
        </header>

        {view === "signin" && <>
          <div className="auth-channel-tabs" role="tablist" aria-label="Sign-in method" onKeyDown={event => {
            if (busy || mode === "staff" || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const next = event.key === "Home" ? "mobile" : event.key === "End" ? "email" : channel === "email" ? "mobile" : "email";
            chooseChannel(next); document.getElementById(`login-${next}-tab`)?.focus();
          }}>
            <button id="login-mobile-tab" type="button" role="tab" tabIndex={channel === "mobile" ? 0 : -1} aria-selected={channel === "mobile"} aria-controls="login-panel" disabled={busy || mode === "staff"} onClick={() => chooseChannel("mobile")}><Smartphone size={23}/>Mobile OTP</button>
            <button id="login-email-tab" type="button" role="tab" tabIndex={channel === "email" ? 0 : -1} aria-selected={channel === "email"} aria-controls="login-panel" disabled={busy} onClick={() => chooseChannel("email")}><Mail size={25}/>Email</button>
          </div>
          <form id="login-panel" className="login-form auth-signin-form" role="tabpanel" aria-labelledby={channel === "email" ? "login-email-tab" : "login-mobile-tab"} method="post" action="/api/session" onSubmit={signIn} aria-busy={busy}>
            {channel === "email" ? <>
              <label className="auth-field" htmlFor="login-email"><span>Email Address <em>*</em></span><input id="login-email" name="email" type="email" autoComplete="username" placeholder="Enter email address" required maxLength={254} value={email} disabled={busy} onChange={event => setEmail(event.target.value)}/></label>
              <label className="auth-field" htmlFor="login-password"><span>Password <em>*</em></span><input id="login-password" name="password" type={passwordVisible ? "text" : "password"} autoComplete="current-password" placeholder="Enter password" required maxLength={128} value={password} disabled={busy} onChange={event => setPassword(event.target.value)}/></label>
              <div className="auth-password-options"><label className="auth-show-password"><input type="checkbox" aria-label={passwordVisible ? "Hide password" : "Show password"} aria-controls="login-password" checked={passwordVisible} onChange={event => setPasswordVisible(event.target.checked)}/><span>Show password</span></label><button className="auth-link" type="button" disabled={busy} onClick={() => navigate("forgot")}>Forgot Password?</button></div>
            </> : <label className="auth-field" htmlFor="login-mobile"><span>Mobile Number <em>*</em></span><PhoneField/></label>}
            {alert}
            <button className="auth-primary" type="submit" disabled={busy || !ready}>{busy ? "Signing in…" : channel === "mobile" ? "Send OTP" : "Sign In"}</button>
            {channel === "mobile" && <p className="auth-availability">Mobile OTP is not connected yet. Use Email to sign in.</p>}
          </form>
          <div className="auth-divider"><span>OR</span></div>
          {mode === "owner" ? <p className="auth-account-prompt">Don’t have an account? <button className="auth-link" type="button" disabled={busy} onClick={() => navigate("signup")}>Sign Up Now</button></p> : <p className="auth-account-prompt auth-staff-help">Use the email and password provided by your business owner.</p>}
          <button className="auth-mode-switch" type="button" disabled={busy} onClick={() => navigate("signin", mode === "owner" ? "staff" : "owner")}><LogIn size={23}/>{mode === "owner" ? "Staff Login" : "Owner Login"}</button>
        </>}

        {view === "forgot" && <form className="auth-recovery-form" method="post" action="/login" onSubmit={recover}>
          <label className="auth-field" htmlFor="login-recovery"><span>Mobile number / Email <em>*</em></span><input id="login-recovery" name="recovery" type="text" autoComplete="username" placeholder="Enter Mobile number / Email" required maxLength={254}/></label>
          {alert}<button className="auth-primary" type="submit" disabled={!ready}>Send OTP</button>
          <p className="auth-availability">Password recovery requires a connected OTP or email service.</p>
        </form>}

        {view === "signup" && <form className="auth-signup-form" method="post" action="/login" onSubmit={signUp}>
          <div className="auth-name-fields">
            <label className="auth-field" htmlFor="signup-first-name"><span>First name <em>*</em></span><input id="signup-first-name" name="firstName" placeholder="Enter first name" autoComplete="given-name" required maxLength={100}/></label>
            <label className="auth-field" htmlFor="signup-last-name"><span>Last name <em>*</em></span><input id="signup-last-name" name="lastName" placeholder="Enter last name" autoComplete="family-name" required maxLength={100}/></label>
          </div>
          <label className="auth-field" htmlFor="signup-email"><span>Email address <em>*</em></span><input id="signup-email" name="signupEmail" type="email" placeholder="Enter email address" autoComplete="email" required maxLength={254}/></label>
          <label className="auth-field" htmlFor="signup-mobile"><span>Mobile number <em>*</em></span><PhoneField id="signup-mobile"/></label>
          <label className="auth-field" htmlFor="signup-password"><span>Password <em>*</em></span><span className="auth-password-input"><input id="signup-password" name="signupPassword" type={signupPasswordVisible ? "text" : "password"} placeholder="Enter password" autoComplete="new-password" required minLength={12} maxLength={128}/><button type="button" aria-label={signupPasswordVisible ? "Hide signup password" : "Show signup password"} aria-pressed={signupPasswordVisible} aria-controls="signup-password" onClick={() => setSignupPasswordVisible(value => !value)}>{signupPasswordVisible ? <EyeOff size={23}/> : <Eye size={23}/>}</button></span></label>
          <label className="auth-field" htmlFor="signup-confirm-password"><span>Confirm password <em>*</em></span><input id="signup-confirm-password" name="confirmPassword" type="password" placeholder="Enter confirm password" autoComplete="new-password" required minLength={12} maxLength={128}/></label>
          <div className="auth-registration-copy"><p>By signing up, you confirm that you have read and agree to the <button ref={policyTrigger} className="auth-link" type="button" onClick={() => setShowPolicy(true)}>Terms of Service &amp; Privacy Policy</button>.</p><p>Marketing messages are optional and require your separate consent. You can opt out at any time. Message frequency varies. Message and data rates may apply.</p></div>
          {alert}<button className="auth-primary" type="submit" disabled={!ready}>Sign Up For Free</button>
          <p className="auth-availability">Self-service registration is not connected. Contact your administrator for an account.</p>
          <p className="auth-account-prompt">Already have an account? <button className="auth-link" type="button" onClick={() => navigate("signin", "owner")}>Sign In</button></p>
        </form>}
      </section>
    </div>
    {showPolicy && <dialog className="auth-policy-dialog" ref={element => { if (element && !element.open) element.showModal(); }} aria-labelledby="auth-policy-title" onCancel={event => { event.preventDefault(); closePolicy(); }} onClose={closePolicy}><header><h2 id="auth-policy-title">Terms &amp; Privacy</h2><button type="button" aria-label="Close terms and privacy" onClick={closePolicy}><X size={22}/></button></header><p>Published terms and a privacy policy have not been configured for this application. Self-service registration is unavailable. Please contact your administrator before sharing registration information.</p><button className="auth-primary" type="button" onClick={closePolicy}>Back to sign up</button></dialog>}
  </main>;
}
