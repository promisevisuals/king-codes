import { createFileRoute } from "@tanstack/react-router";
import { PinUnlock } from "@/components/pin-unlock";
import { PublicShell } from "@/components/public-shell";
import { resolveProtectedCode } from "@/lib/api/codes";

export const Route = createFileRoute("/s/$id")({ component: ProtectedCode });

function ProtectedCode() {
  const { id } = Route.useParams();
  return (
    <PublicShell>
      <PinUnlock kind="code" unlock={(pin) => resolveProtectedCode(id, pin)} />
    </PublicShell>
  );
}
