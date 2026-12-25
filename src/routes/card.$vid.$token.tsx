/**
 * Rewards card link a guest sends to their own WhatsApp: /card/<venue id>/<card code>.
 * Opening it saves the card on this phone, so points carry over to a new phone.
 */
import { createFileRoute } from "@tanstack/react-router";
import { Gift } from "lucide-react";
import { useEffect, useState } from "react";
import { saveCard } from "@/lib/api/dine";

export const Route = createFileRoute("/card/$vid/$token")({ component: CardPage });

function CardPage() {
  const { vid, token } = Route.useParams();
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (/^[0-9a-f-]{36}$/i.test(vid) && token.length >= 16) {
      saveCard(vid, token);
      setSaved(true);
    }
  }, [vid, token]);
  return (
    <main className="kd-page kd-center">
      <div className="kd-card kd-empty">
        <Gift aria-hidden />
        <h1>{saved ? "Your rewards card is on this phone" : "This card link isn't complete"}</h1>
        <p className="kd-mute">
          {saved
            ? "Next time you visit, scan the code on your table. Your points will be there."
            : "Open the link from your WhatsApp message again, or ask the venue for help."}
        </p>
      </div>
    </main>
  );
}
