import type { ErrorComponentProps } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";

export function AppErrorComponent({ error }: ErrorComponentProps) {
  const message = error instanceof Error && error.message ? error.message : "Something unexpected happened.";
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-paper px-6 text-center text-ink">
      <TriangleAlert className="size-10 text-warn" aria-hidden="true" />
      <h1 className="font-display text-2xl">This page hit a problem</h1>
      <p className="max-w-md break-words text-sm text-mute">{message}</p>
      <a href="/app" className="mt-2 rounded-xl bg-ink px-4 py-2.5 font-semibold text-paper">
        Back to King Codes
      </a>
    </main>
  );
}
