import { createFileRoute } from "@tanstack/react-router";
import clsx from "clsx";
import { CircleCheck, Clock, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { CrownMark } from "@/components/brand";
import { Button, Field, Input } from "@/components/ui";
import { checkinInfo, staffCheckin, type CheckinResult } from "@/lib/api/business";
import { deviceId } from "@/lib/checkin";

export const Route = createFileRoute("/checkin/$orgId")({
  validateSearch: (s: Record<string, unknown>): { t?: string; s?: string } => ({
    t: typeof s.t === "string" || typeof s.t === "number" ? String(s.t) : undefined,
    s: typeof s.s === "string" ? s.s : undefined,
  }),
  component: Checkin,
});

const idKey = (org: string) => `kc-staff-id:${org}`;

function Checkin() {
  const { orgId } = Route.useParams();
  const { t, s } = Route.useSearch();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [remembered, setRemembered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<CheckinResult | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(idKey(orgId));
      if (saved) {
        setCode(saved);
        setRemembered(true);
      }
    } catch {
      /* ignore */
    }
    checkinInfo(orgId)
      .then((i) => setName(i.organisation))
      .catch(() => undefined);
  }, [orgId]);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      const r = await staffCheckin({ org_id: orgId, employee_code: code.trim().toUpperCase(), t, s, device_id: deviceId() });
      setResult(r);
      if (r.organisation) setName(r.organisation);
      try {
        localStorage.setItem(idKey(orgId), code.trim().toUpperCase());
      } catch {
        /* ignore */
      }
      if ("vibrate" in navigator) navigator.vibrate?.([40, 40, 80]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Check-in failed. Scan the door code again.");
    } finally {
      setBusy(false);
    }
  }

  const missing = !t || !s;

  return (
    <main className="page-safe flex min-h-dvh flex-col bg-paper px-5">
      <header className="flex items-center gap-2.5 py-2">
        <CrownMark className="size-8" />
        <span className="font-display text-lg text-ink">{name || "Staff check-in"}</span>
      </header>
      <section className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center pb-10">
        {result ? (
          <div className="text-center">
            <span
              className={clsx(
                "mx-auto grid size-24 place-items-center rounded-full",
                result.action === "out" ? "bg-sunk text-ink" : result.late ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok",
              )}
            >
              {result.action === "out" ? <LogOut className="size-12" /> : result.late ? <Clock className="size-12" /> : <CircleCheck className="size-12" />}
            </span>
            <h1 className="mt-6 font-display text-4xl text-ink">
              {result.action === "in" ? `Welcome, ${result.name.split(" ")[0]}` : result.action === "out" ? `Goodbye, ${result.name.split(" ")[0]}` : "Already done"}
            </h1>
            <p className="mt-2 text-lg text-mute">
              {result.action === "in"
                ? `Checked in at ${result.time}${result.late ? ". You're marked late today." : ". You're on time."}`
                : result.action === "out"
                  ? `Checked out at ${result.time}.`
                  : `You've already checked in and out today.`}
            </p>
            <p className="mt-8 text-sm text-mute">You can close this page.</p>
          </div>
        ) : missing ? (
          <div className="text-center">
            <h1 className="font-display text-3xl text-ink">Scan the door code</h1>
            <p className="mt-2 text-mute">This page only works when opened from the check-in QR at your workplace.</p>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <h1 className="font-display text-4xl leading-tight text-ink">{remembered ? "Tap to clock in or out" : "Enter your staff ID"}</h1>
            <p className="mt-2 text-mute">{remembered ? "Not you? Change the ID below." : "Your manager gave you this ID. This phone remembers it for next time."}</p>
            <Field label="Staff ID" className="mt-6">
              <Input
                value={code}
                autoFocus={!remembered}
                autoCapitalize="characters"
                autoComplete="off"
                onChange={(e) => {
                  setCode(e.target.value.replace(/\s/g, "").slice(0, 20));
                  setRemembered(false);
                }}
                className="!min-h-14 text-center text-2xl tracking-[0.2em] uppercase"
              />
            </Field>
            {error ? (
              <p role="alert" className="mt-3 text-sm font-semibold text-danger">
                {error}
              </p>
            ) : null}
            <Button type="submit" variant="primary" size="lg" block busy={busy} disabled={!code.trim()} className="mt-5 !min-h-14 text-lg">
              Clock in / out
            </Button>
          </form>
        )}
      </section>
    </main>
  );
}
