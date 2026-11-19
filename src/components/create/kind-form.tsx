import clsx from "clsx";
import {
  CalendarDays,
  Contact,
  Globe,
  Landmark,
  LayoutList,
  ListOrdered,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  Type,
  Wifi,
  type LucideIcon,
} from "lucide-react";
import { Field, Input, Select, Textarea, Toggle } from "@/components/ui";
import { KINDS, type ContentKind, type KindDef } from "@/lib/qr/content";

export const KIND_ICONS: Record<ContentKind, LucideIcon> = {
  url: Globe,
  text: Type,
  whatsapp: MessageCircle,
  wifi: Wifi,
  vcard: Contact,
  bank: Landmark,
  event: CalendarDays,
  phone: Phone,
  sms: MessageSquare,
  email: Mail,
  location: MapPin,
  page: LayoutList,
  sequence: ListOrdered,
};

export function KindPicker({ value, onChange }: { value: ContentKind; onChange: (k: ContentKind) => void }) {
  return (
    <div role="radiogroup" aria-label="What should the code do?" className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
      {KINDS.map((k) => {
        const Icon = KIND_ICONS[k.kind];
        const active = value === k.kind;
        return (
          <button
            key={k.kind}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(k.kind)}
            className={clsx(
              "flex min-h-[4.5rem] flex-col items-start justify-between rounded-2xl border p-3 text-left transition",
              active ? "border-ink bg-ink text-paper" : "border-line bg-card text-ink hover:border-gold",
            )}
          >
            <Icon className={clsx("size-5", active ? "text-gold" : "text-gold-deep")} aria-hidden="true" />
            <span>
              <span className="block text-sm font-semibold leading-tight">{k.name}</span>
              <span className={clsx("block text-xs", active ? "text-paper/70" : "text-mute")}>{k.blurb}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function KindForm({
  def,
  values,
  onChange,
}: {
  def: KindDef;
  values: Record<string, string>;
  onChange: (values: Record<string, string>) => void;
}) {
  const set = (key: string, value: string) => onChange({ ...values, [key]: value });
  const visible = def.fields.filter((f) => {
    if (def.kind !== "whatsapp") return true;
    if (values.mode === "group") return f.key === "mode" || f.key === "group";
    return f.key !== "group";
  });
  const hidePassword = def.kind === "wifi" && values.security === "nopass";

  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-4">
      {visible.map((f) => {
        if (hidePassword && f.key === "password") return null;
        const id = `kc-${def.kind}-${f.key}`;
        const span = f.half ? "col-span-2 sm:col-span-1" : "col-span-2";
        if (f.type === "toggle") {
          return (
            <div key={f.key} className={clsx(span, "flex items-end pb-2")}>
              <div className="w-full">
                <Toggle checked={values[f.key] === "true"} onChange={(v) => set(f.key, String(v))} label={f.label} />
              </div>
            </div>
          );
        }
        return (
          <Field key={f.key} label={f.label} hint={f.hint} htmlFor={id} className={span}>
            {f.type === "textarea" ? (
              <Textarea id={id} value={values[f.key] || ""} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} rows={def.kind === "text" ? 5 : 3} />
            ) : f.type === "select" ? (
              <Select id={id} value={values[f.key] || f.options?.[0]?.value} onChange={(e) => set(f.key, e.target.value)}>
                {f.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                id={id}
                type={f.type === "url" ? "text" : f.type}
                inputMode={f.type === "url" ? "url" : f.type === "tel" || f.type === "number" ? "tel" : undefined}
                autoCapitalize={f.type === "url" || f.type === "email" ? "none" : undefined}
                autoCorrect={f.type === "url" || f.type === "email" ? "off" : undefined}
                value={values[f.key] || ""}
                placeholder={f.placeholder}
                onChange={(e) => set(f.key, e.target.value)}
              />
            )}
          </Field>
        );
      })}
    </div>
  );
}
