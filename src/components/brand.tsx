import clsx from "clsx";

/** Crown mark: three points, jewel tips, and a QR finder "eye" as the centre jewel. */
export function CrownMark({ className, eye = "var(--color-onyx)" }: { className?: string; eye?: string }) {
  return (
    <svg viewBox="80 80 352 352" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="kc-gold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#F1CF72" />
          <stop offset=".55" stopColor="#D4A63A" />
          <stop offset="1" stopColor="#B8862A" />
        </linearGradient>
      </defs>
      <path
        d="M104 350 L96 178 Q95 160 110 170 L180 236 L244 128 Q256 108 268 128 L332 236 L402 170 Q417 160 416 178 L408 350 Z"
        fill="url(#kc-gold)"
        stroke="url(#kc-gold)"
        strokeWidth="10"
        strokeLinejoin="round"
      />
      <rect x="96" y="368" width="320" height="46" rx="14" fill="url(#kc-gold)" />
      <circle cx="98" cy="150" r="19" fill="url(#kc-gold)" />
      <circle cx="256" cy="96" r="19" fill="url(#kc-gold)" />
      <circle cx="414" cy="150" r="19" fill="url(#kc-gold)" />
      <rect x="211" y="246" width="90" height="90" rx="18" fill="none" stroke={eye} strokeWidth="15" />
      <rect x="237" y="272" width="38" height="38" rx="8" fill={eye} />
    </svg>
  );
}

export function AppIcon({ className }: { className?: string }) {
  return (
    <span className={clsx("grid place-items-center rounded-[28%] bg-onyx", className)}>
      <CrownMark className="h-[62%] w-[62%]" eye="#17131F" />
    </span>
  );
}

export function Wordmark({ className, tone = "ink" }: { className?: string; tone?: "ink" | "ivory" }) {
  return (
    <span className={clsx("inline-flex items-center gap-2.5", className)}>
      <AppIcon className="size-9" />
      <span className={clsx("font-display text-[1.35rem] leading-none tracking-tight", tone === "ivory" ? "text-[#FAF8F3]" : "text-ink")}>
        King Codes
      </span>
    </span>
  );
}
