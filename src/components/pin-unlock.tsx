import { Copy, Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Field, Input } from "@/components/ui";

/** Shared PIN screen for protected QR codes and protected barcodes. */
export function PinUnlock({ kind, unlock }: { kind: "code" | "barcode"; unlock: (pin: string) => Promise<{ label: string; payload: string }> }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ label: string; payload: string } | null>(null);

  if (result) {
    const isLink = /^https?:\/\//i.test(result.payload);
    return (
      <div>
        <span className="grid size-14 place-items-center rounded-2xl bg-ok-soft text-ok">
          <LockOpen className="size-7" />
        </span>
        <h1 className="mt-5 font-display text-3xl text-ink">{result.label || "Unlocked"}</h1>
        <div className="mt-4 whitespace-pre-wrap break-words rounded-2xl bg-card p-4 text-ink shadow-card">{result.payload}</div>
        <div className="mt-4 flex flex-wrap gap-2">
          {isLink ? (
            <a href={result.payload} target="_blank" rel="noopener noreferrer" className="contents">
              <Button variant="primary">Open link</Button>
            </a>
          ) : null}
          <Button onClick={() => void navigator.clipboard?.writeText(result.payload).then(() => toast.success("Copied."))}>
            <Copy className="size-4" /> Copy
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setResult(null);
              setPin("");
            }}
          >
            <Lock className="size-4" /> Lock again
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          setResult(await unlock(pin));
        } catch (err) {
          setError(err instanceof Error ? err.message : "Couldn't unlock.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <span className="grid size-14 place-items-center rounded-2xl bg-gold-soft text-gold-deep">
        <Lock className="size-7" />
      </span>
      <h1 className="mt-5 font-display text-3xl text-ink">This {kind === "barcode" ? "barcode" : "code"} is private</h1>
      <p className="mt-2 text-mute">Enter the PIN the owner gave you.</p>
      <Field label="PIN" className="mt-6">
        <Input
          type="password"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={8}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
          className="!min-h-14 text-center text-2xl tracking-[0.5em]"
        />
      </Field>
      {error ? (
        <p role="alert" className="mt-3 text-sm font-semibold text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="primary" size="lg" block className="mt-4" busy={busy} disabled={pin.length < 4}>
        Unlock
      </Button>
      <p className="mt-4 text-center text-xs text-mute">After 8 wrong tries, unlocking pauses for 15 minutes.</p>
    </form>
  );
}
