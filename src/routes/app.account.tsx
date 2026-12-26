import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { usePlayApp } from "@/lib/playstore";
import clsx from "clsx";
import { Check, Copy, Download, Eye, EyeOff, LifeBuoy, LogOut, Moon, Smartphone, Sun, SunMoon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Field, Input, Notice, PageHeader, Panel, Segmented, Textarea } from "@/components/ui";
import { BUSINESS_FEATURES, PRO_FEATURES } from "@/components/upgrade-dialog";
import { isStandalone, promptInstall, ShareAppButton, useInstallAvailable } from "@/components/install-prompt";
import { createSupportTicket, submitPayment } from "@/lib/api/account";
import { requestPasswordReset, signIn, signOut, signUp, updatePassword, verifySignupOtp } from "@/lib/api/auth";
import { DeviceLockedError, takeLockedMessage } from "@/lib/api/device";
import { isConfigured } from "@/lib/api/core";
import { naira, useApp } from "@/lib/app-state";

type Tab = "profile" | "plan" | "settings" | "help";

export const Route = createFileRoute("/app/account")({
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => ({
    tab: ["profile", "plan", "settings", "help"].includes(String(s.tab)) ? (s.tab as Tab) : undefined,
  }),
  component: AccountPage,
});

function AccountPage() {
  const { session, ready } = useApp();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const [recoveryToken, setRecoveryToken] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    if (params.get("type") === "recovery" && params.get("access_token")) {
      setRecoveryToken(params.get("access_token") || "");
      window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
    }
  }, []);

  if (recoveryToken) return <ResetPassword token={recoveryToken} onDone={() => setRecoveryToken("")} />;
  if (!ready) return null;
  if (!session) return <AuthScreen />;

  const tab: Tab = search.tab ?? "profile";
  return (
    <div>
      <PageHeader title="Account" description={session.user.email} />
      <div className="mb-5 max-w-xl">
        <Segmented
          label="Account section"
          value={tab}
          onChange={(t) => void navigate({ to: "/app/account", search: { tab: t } })}
          options={[
            { value: "profile", label: "Profile" },
            { value: "plan", label: "Plan" },
            { value: "settings", label: "Settings" },
            { value: "help", label: "Help" },
          ]}
        />
      </div>
      {tab === "profile" ? <Profile /> : tab === "plan" ? <PlanTab /> : tab === "settings" ? <Settings /> : <Help />}
    </div>
  );
}

/* ---------------- Sign in / sign up ---------------- */

function AuthScreen() {
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpPending, setOtpPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lockNotice, setLockNotice] = useState("");

  useEffect(() => {
    const m = takeLockedMessage();
    if (m) setLockNotice(m);
  }, []);

  async function submit() {
    setBusy(true);
    setError("");
    setLockNotice("");
    try {
      if (mode === "forgot") {
        if (!email.trim()) throw new Error("Enter your email address.");
        await requestPasswordReset(email);
        toast.success("If that email has an account, a reset link is on its way.");
        setMode("signin");
      } else if (mode === "signup") {
        if (otpPending) {
          if (!/^\d{6,8}$/.test(otp)) throw new Error("Enter the code from your email.");
          await verifySignupOtp(email, otp);
          toast.success("Email confirmed. Welcome to King Codes.");
        } else {
          if (!name.trim()) throw new Error("Enter your name.");
          if (password.length < 8) throw new Error("Use at least 8 characters for your password.");
          await signUp(email, password, name);
          setOtpPending(true);
          toast.success("We emailed you a verification code.");
        }
      } else {
        await signIn(email, password);
        toast.success("Signed in.");
      }
    } catch (e) {
      if (e instanceof DeviceLockedError) {
        setLockNotice(e.message);
        return;
      }
      const message = e instanceof Error ? e.message : "Something went wrong.";
      setError(/invalid login/i.test(message) ? "Email or password is wrong." : message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-8 lg:grid-cols-[1fr_440px] lg:items-center">
      <div className="hidden lg:block">
        <h1 className="font-display text-5xl leading-[1.05] tracking-tight text-ink">Your codes, on every device.</h1>
        <p className="mt-4 max-w-md text-lg text-mute">Save designs, change dynamic links after printing, see who scanned, and run staff check-in.</p>
        <ul className="mt-6 space-y-2 text-ink">
          {["Free to create and download, forever", "Save codes with their design", "Scan insights by day, device and city"].map((t) => (
            <li key={t} className="flex gap-2">
              <Check className="mt-0.5 size-5 text-gold-deep" /> {t}
            </li>
          ))}
        </ul>
      </div>
      <Panel>
        {!isConfigured() ? (
          <Notice tone="danger">Accounts aren't configured on this deployment. Set the Supabase environment variables in Vercel.</Notice>
        ) : null}
        <h2 className="font-display text-3xl text-ink">
          {mode === "signup" ? (otpPending ? "Check your email" : "Create your account") : mode === "forgot" ? "Reset your password" : "Welcome back"}
        </h2>
        <p className="mt-1 text-sm text-mute">
          {otpPending ? `Enter the code we sent to ${email}.` : mode === "forgot" ? "We'll email you a link to set a new password." : "Sign in to save codes and track scans."}
        </p>
        {lockNotice ? (
          <div className="mt-4 rounded-2xl border border-gold/40 bg-gold/10 p-4 text-sm leading-relaxed text-ink" role="status">
            <p className="font-semibold">You’re already signed in on another device</p>
            <p className="mt-1">{lockNotice}</p>
            <p className="mt-2 text-xs text-mute">Lost that device? It frees itself after 7 days without use, or contact support and we’ll help.</p>
          </div>
        ) : null}
        <form
          className="mt-5 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {mode === "signup" && !otpPending ? (
            <Field label="Full name">
              <Input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          ) : null}
          {!otpPending ? (
            <Field label="Email">
              <Input type="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
          ) : (
            <Field label="Verification code">
              <Input
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 8))}
                className="text-center text-2xl tracking-[0.4em]"
              />
            </Field>
          )}
          {mode !== "forgot" && !otpPending ? (
            <Field label="Password" hint={mode === "signup" ? "At least 8 characters." : undefined}>
              <div className="relative">
                <Input
                  type={show ? "text" : "password"}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? "Hide password" : "Show password"}
                  className="absolute right-1 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-lg text-mute hover:text-ink"
                >
                  {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </Field>
          ) : null}
          {error ? (
            <p role="alert" className="text-sm font-semibold text-danger">
              {error}
            </p>
          ) : null}
          <Button type="submit" variant="primary" size="lg" block busy={busy}>
            {mode === "signup" ? (otpPending ? "Confirm email" : "Create account") : mode === "forgot" ? "Send reset link" : "Sign in"}
          </Button>
        </form>
        <div className="mt-4 flex flex-wrap justify-between gap-2 text-sm">
          {mode === "signin" ? (
            <>
              <button type="button" className="font-semibold text-gold-deep" onClick={() => setMode("signup")}>
                Create an account
              </button>
              <button type="button" className="text-mute hover:text-ink" onClick={() => setMode("forgot")}>
                Forgot password?
              </button>
            </>
          ) : (
            <button
              type="button"
              className="font-semibold text-gold-deep"
              onClick={() => {
                setMode("signin");
                setOtpPending(false);
                setError("");
              }}
            >
              I already have an account
            </button>
          )}
        </div>
      </Panel>
    </div>
  );
}

function ResetPassword({ token, onDone }: { token: string; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="mx-auto max-w-md">
      <Panel title="Set a new password">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (password.length < 8) return toast.error("Use at least 8 characters.");
            setBusy(true);
            try {
              await updatePassword(token, password);
              toast.success("Password changed. Sign in with your new password.");
              onDone();
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Couldn't change the password. Request a new link.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="New password" hint="At least 8 characters.">
            <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" block busy={busy}>
            Save password
          </Button>
        </form>
      </Panel>
    </div>
  );
}

/* ---------------- Profile ---------------- */

function Profile() {
  const { session, plan, isAdmin, subscription } = useApp();
  const name = session?.user.user_metadata?.full_name;
  const end = subscription?.expires_at ? new Date(subscription.expires_at).toLocaleDateString("en-NG", { dateStyle: "long" }) : null;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title={name || "Your profile"}>
        <dl className="space-y-3 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-mute">Email</dt>
            <dd className="truncate font-semibold text-ink">{session?.user.email}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-mute">Plan</dt>
            <dd className="font-semibold text-ink">{isAdmin ? "Administrator" : plan === "free" ? "Free" : plan === "pro" ? "Pro" : "Business"}</dd>
          </div>
          {end && plan !== "free" ? (
            <div className="flex justify-between gap-3">
              <dt className="text-mute">Renews or ends</dt>
              <dd className="font-semibold text-ink">{end}</dd>
            </div>
          ) : null}
        </dl>
        <Button
          className="mt-6"
          variant="ghost"
          onClick={() => {
            void signOut().then(() => toast.success("Signed out."));
          }}
        >
          <LogOut className="size-4" /> Sign out
        </Button>
      </Panel>
      <InstallCard />
    </div>
  );
}

function InstallCard() {
  const canPrompt = useInstallAvailable();
  const [installed, setInstalled] = useState(false);
  useEffect(() => setInstalled(isStandalone()), []);
  const ios = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
  return (
    <Panel title="Install the app" description="King Codes works like a normal app from your home screen, and scanning works offline.">
      {installed ? (
        <Notice tone="ok">Installed on this device.</Notice>
      ) : canPrompt ? (
        <Button variant="gold" onClick={() => void promptInstall()}>
          <Download className="size-4" /> Install King Codes
        </Button>
      ) : (
        <p className="flex gap-2 text-sm text-mute">
          <Smartphone className="size-5 shrink-0 text-gold-deep" />
          {ios ? "In Safari, tap Share, then Add to Home Screen." : "Open your browser menu and choose Install app or Add to Home screen."}
        </p>
      )}
      <div className="mt-4">
        <ShareAppButton />
      </div>
    </Panel>
  );
}

/* ---------------- Plan ---------------- */

function PlanTab() {
  const { plan, isAdmin, prices, pricesLive, refreshPlan } = useApp();
  const play = usePlayApp();
  const [period, setPeriod] = useState<"monthly" | "yearly">("monthly");
  const [paying, setPaying] = useState<"pro" | "business" | null>(null);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);

  const price = (p: "pro" | "business") => (p === "pro" ? (period === "monthly" ? prices.pro_monthly_ngn : prices.pro_yearly_ngn) : period === "monthly" ? prices.business_monthly_ngn : prices.business_yearly_ngn);

  const plans: { id: "free" | "pro" | "business"; name: string; price: string; features: string[] }[] = [
    { id: "free", name: "Free", price: naira(0), features: ["Unlimited QR codes and barcodes", "Full designer: colours, shapes, frames", "SVG, PNG and PDF downloads", "Bulk: 10 codes at a time", "Scanner with smart actions"] },
    { id: "pro", name: "Pro", price: naira(price("pro")), features: PRO_FEATURES },
    { id: "business", name: "Business", price: naira(price("business")), features: BUSINESS_FEATURES },
  ];

  // Google Play app: show the plans and which one is active, with no prices or payment steps.
  if (play) {
    return (
      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((p) => {
          const current = isAdmin ? p.id === "business" : plan === p.id;
          return (
            <div key={p.id} className="flex flex-col rounded-[24px] bg-card p-6 shadow-card">
              <p className="font-semibold text-gold-deep">{p.name}</p>
              <ul className="mt-4 flex-1 space-y-2 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-gold-deep" /> {f}
                  </li>
                ))}
              </ul>
              {current ? <p className="mt-6 text-center text-sm font-semibold text-ok">Your current plan</p> : null}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="w-72">
        <Segmented label="Billing period" size="sm" value={period} onChange={setPeriod} options={[{ value: "monthly", label: "Monthly" }, { value: "yearly", label: "Yearly" }]} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {plans.map((p) => {
          const current = isAdmin ? p.id === "business" : plan === p.id;
          const featured = p.id === "pro";
          return (
            <div key={p.id} className={clsx("flex flex-col rounded-[24px] p-6", featured ? "bg-onyx text-[#FAF8F3]" : "bg-card shadow-card")}>
              <p className={clsx("font-semibold", featured ? "text-[#F1CF72]" : "text-gold-deep")}>{p.name}</p>
              <p className="mt-2 font-display text-4xl">{p.price}</p>
              <p className={clsx("text-sm", featured ? "text-[#A69FB2]" : "text-mute")}>{p.id === "free" ? "forever" : period === "monthly" ? "per month" : "per year, 2 months free"}</p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className={clsx("mt-0.5 size-4 shrink-0", featured ? "text-[#F1CF72]" : "text-gold-deep")} /> {f}
                  </li>
                ))}
              </ul>
              {current ? (
                <p className={clsx("mt-6 text-center text-sm font-semibold", featured ? "text-[#F1CF72]" : "text-ok")}>Your current plan</p>
              ) : p.id !== "free" ? (
                <Button variant={featured ? "gold" : "primary"} className="mt-6" onClick={() => setPaying(p.id as "pro" | "business")}>
                  Choose {p.name}
                </Button>
              ) : null}
            </div>
          );
        })}
      </div>
      {!pricesLive ? <p className="text-sm text-mute">Showing standard prices. Live prices couldn't be loaded.</p> : null}

      {paying ? (
        <Panel title={`Activate ${paying === "pro" ? "Pro" : "Business"} · ${naira(price(paying))}`}>
          {prices.payment_enabled && prices.account_number ? (
            <div className="space-y-4">
              <p className="text-sm text-mute">Transfer exactly {naira(price(paying))} to the account below, then paste your transfer reference. Your plan switches on once the payment is confirmed.</p>
              <div className="grid gap-2 rounded-2xl bg-sunk p-4 sm:grid-cols-3">
                {[
                  ["Bank", prices.bank_name],
                  ["Account name", prices.account_name],
                  ["Account number", prices.account_number],
                ].map(([k, v]) => (
                  <div key={k} className="min-w-0">
                    <p className="text-xs text-mute">{k}</p>
                    <button type="button" className="flex items-center gap-1.5 text-left font-semibold text-ink" onClick={() => void navigator.clipboard?.writeText(v || "").then(() => toast.success(`${k} copied.`))}>
                      <span className="truncate">{v}</span> <Copy className="size-3.5 shrink-0 text-mute" />
                    </button>
                  </div>
                ))}
              </div>
              <Field label="Transfer reference">
                <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="From your bank app receipt" />
              </Field>
              <Button
                variant="primary"
                busy={busy}
                disabled={!reference.trim()}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await submitPayment(paying, period, price(paying), reference);
                    toast.success("Payment submitted. We'll confirm it shortly.");
                    setPaying(null);
                    setReference("");
                    void refreshPlan();
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Couldn't submit the payment.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                I've paid · submit reference
              </Button>
            </div>
          ) : (
            <Notice>
              Online payment isn't open yet. Send us a message from the Help tab with the plan you want and we'll activate it for you.
            </Notice>
          )}
        </Panel>
      ) : null}
    </div>
  );
}

/* ---------------- Settings ---------------- */

function Settings() {
  const [theme, setTheme] = useState<"system" | "light" | "dark">("system");
  useEffect(() => {
    try {
      const t = localStorage.getItem("kc-theme");
      if (t === "light" || t === "dark") setTheme(t);
    } catch {
      /* ignore */
    }
  }, []);
  function apply(t: "system" | "light" | "dark") {
    setTheme(t);
    try {
      if (t === "system") {
        localStorage.removeItem("kc-theme");
        delete document.documentElement.dataset.theme;
      } else {
        localStorage.setItem("kc-theme", t);
        document.documentElement.dataset.theme = t;
      }
    } catch {
      /* ignore */
    }
  }
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Panel title="Appearance">
        <Segmented
          label="Theme"
          value={theme}
          onChange={apply}
          options={[
            { value: "system", label: <><SunMoon className="size-4" /> System</> },
            { value: "light", label: <><Sun className="size-4" /> Light</> },
            { value: "dark", label: <><Moon className="size-4" /> Dark</> },
          ]}
        />
      </Panel>
      <Panel title="Privacy" description="What King Codes keeps.">
        <ul className="space-y-2 text-sm text-mute">
          <li>Scanning happens on your device; scanned images are never uploaded.</li>
          <li>Scan counts record device type and city, never the visitor's name or exact location.</li>
          <li>PINs are stored as salted hashes. We can't see them.</li>
        </ul>
        <p className="mt-3 text-sm">
          <a href="/privacy.html" className="font-semibold text-gold-deep underline">Privacy policy</a> ·{" "}
          <a href="/delete-account.html" className="font-semibold text-gold-deep underline">Delete your account</a>
        </p>
      </Panel>
    </div>
  );
}

/* ---------------- Help ---------------- */

function Help() {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <Panel title="Message support" description="Questions, ideas or a problem with a code. We reply by email.">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await createSupportTicket(subject.trim(), message.trim());
              setSubject("");
              setMessage("");
              toast.success("Message sent. We'll reply by email.");
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Couldn't send your message.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Subject">
            <Input value={subject} maxLength={120} onChange={(e) => setSubject(e.target.value)} />
          </Field>
          <Field label="Message">
            <Textarea value={message} rows={6} maxLength={4000} onChange={(e) => setMessage(e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" busy={busy} disabled={subject.trim().length < 3 || message.trim().length < 5}>
            <LifeBuoy className="size-4" /> Send message
          </Button>
        </form>
      </Panel>
      <Panel title="Quick answers">
        <dl className="space-y-4 text-sm">
          <div>
            <dt className="font-semibold text-ink">Do free QR codes expire?</dt>
            <dd className="mt-1 text-mute">No. A normal QR code holds its content directly and works forever.</dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">What's a dynamic QR?</dt>
            <dd className="mt-1 text-mute">It points to a short link you can change after printing. It also counts scans.</dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">My styled code won't scan</dt>
            <dd className="mt-1 text-mute">Use a darker code colour on a light background, shrink the logo, and keep a quiet zone of 2 or more.</dd>
          </div>
        </dl>
      </Panel>
    </div>
  );
}
