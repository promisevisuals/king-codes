import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppIcon } from "@/components/brand";
import { LegalLink } from "@/components/legal-notice";

/** Frame for pages that people reach by scanning someone else's code. */
export function PublicShell({ children }: { children: ReactNode }) {
  return (
    <main className="page-safe flex min-h-dvh flex-col bg-paper px-5">
      <section className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">{children}</section>
      <footer className="pb-4 text-center">
        <Link to="/" className="inline-flex items-center gap-2 text-sm text-mute hover:text-ink">
          <AppIcon className="size-6" /> Made with King Codes
        </Link>
        <p className="mt-2 text-xs text-mute">A product of PROMISEVISUALS · Made in Nigeria</p>
        <LegalLink className="text-xs text-mute" />
      </footer>
    </main>
  );
}
