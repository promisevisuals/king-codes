/**
 * /w/ is where the "Waiter" home-screen icon opens. It sends the waiter back to the venue they joined.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

export const Route = createFileRoute("/w/")({ component: WaiterHome });

function WaiterHome() {
  const [none, setNone] = useState(false);
  useEffect(() => {
    let last: string | null = null;
    try {
      last = localStorage.getItem("kc-waiter-last");
    } catch {
      /* private mode */
    }
    if (last) window.location.replace(`/w/${last}`);
    else setNone(true);
  }, []);
  return (
    <main className="kw-page kw-center">
      <p className="kw-mute">{none ? "Open the waiter link your manager sent you to get started." : "Opening…"}</p>
    </main>
  );
}
