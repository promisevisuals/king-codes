import { Plus, Trash2 } from "lucide-react";
import { Button, Textarea } from "@/components/ui";

/** One QR, many messages: scan 1 shows message 1, scan 2 shows message 2, and so on. */
export function SequenceBuilder({ messages, onChange }: { messages: string[]; onChange: (m: string[]) => void }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-mute">
        Each scan reveals the next message. Good for raffles, daily devotionals, treasure hunts and numbered vouchers. After the last message, scanners keep seeing the final one.
      </p>
      {messages.map((m, i) => (
        <div key={i} className="flex gap-2">
          <span className="mt-3 w-7 shrink-0 text-right font-display text-lg text-gold-deep tabular-nums">{i + 1}</span>
          <Textarea
            aria-label={`Message ${i + 1}`}
            value={m}
            rows={2}
            maxLength={4000}
            placeholder={i === 0 ? "Shown on the first scan" : `Shown on scan ${i + 1}`}
            onChange={(e) => onChange(messages.map((x, j) => (j === i ? e.target.value : x)))}
          />
          <Button variant="ghost" aria-label={`Remove message ${i + 1}`} disabled={messages.length <= 2} onClick={() => onChange(messages.filter((_, j) => j !== i))}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      {messages.length < 100 ? (
        <Button size="sm" variant="ghost" onClick={() => onChange([...messages, ""])}>
          <Plus className="size-4" /> Add message
        </Button>
      ) : null}
    </div>
  );
}
