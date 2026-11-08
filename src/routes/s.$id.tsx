import { createFileRoute, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { resolveProtectedCode } from "@/lib/king-codes-api";

export const Route = createFileRoute("/s/$id")({ component: ProtectedCode });
function ProtectedCode() {
  const { id } = useParams({ from: "/s/$id" });
  const [pin,setPin]=useState("");
  const [payload,setPayload]=useState("");
  const [label,setLabel]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  async function unlock(){setBusy(true);setError("");try{const d=await resolveProtectedCode(id,pin);setPayload(d.payload);setLabel(d.label||"Protected message");}catch(e){setError(e instanceof Error?e.message:"Unable to open this code.");}finally{setBusy(false);}}
  return <main className="page-safe mx-auto flex min-h-screen w-full max-w-lg flex-col justify-center px-4 py-8"><div className="rounded-3xl border border-line bg-card p-6 shadow-card"><p className="text-xs font-bold uppercase tracking-[0.2em] text-accent">King Codes · Private</p><h1 className="mt-2 font-display text-3xl text-ink">{payload?label:"This code is PIN protected"}</h1>{payload?<><p className="mt-4 whitespace-pre-wrap break-words rounded-xl bg-paper p-4 text-ink">{payload}</p><button onClick={()=>{setPayload("");setPin("");}} className="mt-4 min-h-11 w-full rounded-xl bg-paper font-semibold text-ink">Lock again</button></>:<><p className="mt-2 text-sm text-mute">Enter the PIN shared by the owner to view this content.</p><form onSubmit={e=>{e.preventDefault();void unlock();}}><label htmlFor="pin" className="mt-5 block text-sm font-semibold text-ink">Access PIN</label><input id="pin" type="password" inputMode="numeric" autoComplete="one-time-code" maxLength={12} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,"").slice(0,12))} className="mt-2 min-h-12 w-full rounded-xl bg-paper px-4 text-center text-xl tracking-[0.35em] text-ink" placeholder="••••"/><button disabled={busy||pin.length<4} className="mt-3 min-h-12 w-full rounded-xl bg-accent font-semibold text-on-accent disabled:opacity-40">{busy?"Checking…":"Unlock message"}</button></form><p role="alert" className="mt-3 text-sm text-warn">{error}</p></>}</div><p className="mt-4 text-center text-xs text-mute">Private content is only revealed after the PIN is verified.</p></main>;
}
