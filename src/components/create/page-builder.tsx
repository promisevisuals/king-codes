import { Plus, Trash2 } from "lucide-react";
import { Button, Field, Input, Segmented, Textarea } from "@/components/ui";
import type { PublicPage } from "@/lib/api/codes";

export const EMPTY_PAGE: PublicPage = {
  title: "",
  bio: "",
  theme: "royal",
  links: [{ title: "", url: "" }],
  menu: [],
  whatsapp: "",
};

export function PageBuilder({ page, onChange }: { page: PublicPage; onChange: (p: PublicPage) => void }) {
  const set = <K extends keyof PublicPage>(key: K, value: PublicPage[K]) => onChange({ ...page, [key]: value });
  return (
    <div className="space-y-5">
      <p className="text-sm text-mute">
        One QR, one page with all your links, prices and a WhatsApp button. Edit it any time: the printed QR keeps working.
      </p>
      <Field label="Page title" htmlFor="pg-title">
        <Input id="pg-title" value={page.title} maxLength={60} placeholder="Mama Put Kitchen" onChange={(e) => set("title", e.target.value)} />
      </Field>
      <Field label="Short description" optional htmlFor="pg-bio">
        <Textarea id="pg-bio" value={page.bio} maxLength={240} rows={2} placeholder="Home-cooked meals in Yaba. Open 8am–9pm." onChange={(e) => set("bio", e.target.value)} />
      </Field>
      <Field label="Look">
        <Segmented
          label="Page theme"
          value={page.theme}
          onChange={(v) => set("theme", v)}
          options={[
            { value: "royal", label: "Royal" },
            { value: "ivory", label: "Ivory" },
            { value: "emerald", label: "Emerald" },
          ]}
        />
      </Field>
      <Field label="WhatsApp button" optional hint="Visitors can message you in one tap." htmlFor="pg-wa">
        <Input id="pg-wa" type="tel" value={page.whatsapp || ""} placeholder="0803 000 0000" onChange={(e) => set("whatsapp", e.target.value)} />
      </Field>

      <div>
        <p className="mb-2 text-sm font-semibold text-ink">Links</p>
        <div className="space-y-2">
          {page.links.map((link, i) => (
            <div key={i} className="grid grid-cols-[1fr_1.4fr_auto] gap-2">
              <Input
                aria-label={`Link ${i + 1} title`}
                placeholder="Instagram"
                value={link.title}
                onChange={(e) => set("links", page.links.map((l, j) => (j === i ? { ...l, title: e.target.value } : l)))}
              />
              <Input
                aria-label={`Link ${i + 1} address`}
                placeholder="instagram.com/mamaput"
                autoCapitalize="none"
                value={link.url}
                onChange={(e) => set("links", page.links.map((l, j) => (j === i ? { ...l, url: e.target.value } : l)))}
              />
              <Button variant="ghost" aria-label={`Remove link ${i + 1}`} onClick={() => set("links", page.links.filter((_, j) => j !== i))}>
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
        </div>
        {page.links.length < 12 ? (
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => set("links", [...page.links, { title: "", url: "" }])}>
            <Plus className="size-4" /> Add link
          </Button>
        ) : null}
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold text-ink">
          Menu or price list <span className="font-normal text-mute">(optional)</span>
        </p>
        <div className="space-y-2">
          {page.menu.map((item, i) => (
            <div key={i} className="grid grid-cols-[1.6fr_1fr_auto] gap-2">
              <Input
                aria-label={`Item ${i + 1} name`}
                placeholder="Jollof rice & chicken"
                value={item.name}
                onChange={(e) => set("menu", page.menu.map((m, j) => (j === i ? { ...m, name: e.target.value } : m)))}
              />
              <Input
                aria-label={`Item ${i + 1} price`}
                placeholder="₦3,500"
                value={item.price}
                onChange={(e) => set("menu", page.menu.map((m, j) => (j === i ? { ...m, price: e.target.value } : m)))}
              />
              <Button variant="ghost" aria-label={`Remove item ${i + 1}`} onClick={() => set("menu", page.menu.filter((_, j) => j !== i))}>
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
        </div>
        {page.menu.length < 60 ? (
          <Button size="sm" variant="ghost" className="mt-2" onClick={() => set("menu", [...page.menu, { name: "", price: "" }])}>
            <Plus className="size-4" /> Add item
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function cleanPage(page: PublicPage): PublicPage {
  return {
    ...page,
    title: page.title.trim(),
    bio: page.bio.trim(),
    links: page.links.filter((l) => l.title.trim() && l.url.trim()).map((l) => ({ title: l.title.trim(), url: l.url.trim() })),
    menu: page.menu.filter((m) => m.name.trim()).map((m) => ({ name: m.name.trim(), price: m.price.trim() })),
    whatsapp: page.whatsapp?.trim() || "",
  };
}
