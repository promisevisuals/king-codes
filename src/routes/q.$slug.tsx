import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PublicShell } from "@/components/public-shell";
import { Spinner } from "@/components/ui";
import { resolveSequentialQr } from "@/lib/api/codes";

/** Message series: every scan reveals the next message in the owner's list. */
export const Route = createFileRoute("/q/$slug")({ component: SequentialMessage });

function SequentialMessage() {
  const { slug } = Route.useParams();
  const [data, setData] = useState<{ label: string; message: string; scan_number: number; total_messages: number } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    resolveSequentialQr(slug)
      .then((d) => !cancelled && setData(d))
      .catch((e) => !cancelled && setError(e instanceof Error ? e.message : "This QR is unavailable."));
    return () => {
      cancelled = true;
    };
  }, [slug]);

  return (
    <PublicShell>
      {error ? (
        <>
          <h1 className="font-display text-3xl text-ink">QR unavailable</h1>
          <p className="mt-2 text-mute">{error}</p>
        </>
      ) : !data ? (
        <Spinner label="Opening your message" />
      ) : (
        <>
          <p className="font-display text-lg text-gold-deep tabular-nums">
            {data.scan_number} of {data.total_messages}
          </p>
          <h1 className="mt-1 font-display text-3xl text-ink">{data.label}</h1>
          <div className="mt-5 whitespace-pre-wrap break-words rounded-2xl bg-card p-5 text-lg leading-relaxed text-ink shadow-card">{data.message}</div>
        </>
      )}
    </PublicShell>
  );
}
