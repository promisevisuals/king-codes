import { createFileRoute } from "@tanstack/react-router";
import { PinUnlock } from "@/components/pin-unlock";
import { PublicShell } from "@/components/public-shell";
import { resolveProtectedBarcode } from "@/lib/api/codes";

/** Unlock link for protected barcodes: /b/<id>. The Scan tab opens this automatically. */
export const Route = createFileRoute("/b/$id")({ component: ProtectedBarcode });

function ProtectedBarcode() {
  const { id } = Route.useParams();
  return (
    <PublicShell>
      <PinUnlock kind="barcode" unlock={(pin) => resolveProtectedBarcode(id, pin)} />
    </PublicShell>
  );
}
