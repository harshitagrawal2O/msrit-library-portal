"use client";

import { useState, useTransition } from "react";
import { Alert, Button, Card } from "@/components/ui";
import { saveSiteSettingsAction, type SiteSettingsInput } from "@/lib/cms/site-actions";
import type { MediaInfo } from "@/lib/cms/render-ctx";
import { AreaField, LinkField, MediaField, Repeater, TextField } from "./fields";
import { SitePreview } from "./site-preview";

type Labelled = { label: string; href: string };

export function SiteSettingsForm({ initial, logo, menuPages = [] }: { initial: SiteSettingsInput; logo: MediaInfo | null; menuPages?: string[] }) {
  const [v, setV] = useState<SiteSettingsInput>(initial);
  const [media, setMedia] = useState<Record<string, MediaInfo>>(logo ? { [logo.id]: logo } : {});
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<SiteSettingsInput>) => setV((cur) => ({ ...cur, ...patch }));

  const linkRepeater = (label: string, itemName: string, key: "menuLinks" | "topLinks" | "footerLinks" | "social", max: number, add: string) => (
    <Repeater<Labelled>
      label={label}
      itemName={itemName}
      addLabel={add}
      items={v[key] as Labelled[]}
      max={max}
      onChange={(items) => set({ [key]: items } as Partial<SiteSettingsInput>)}
      makeNew={() => ({ label: "", href: "" })}
      summary={(l) => l.label}
      render={(l, p) => (
        <>
          <TextField label="Name" value={l.label} onChange={(x) => p({ label: x })} maxLength={80} />
          <LinkField value={l.href} onChange={(x) => p({ href: x })} />
        </>
      )}
    />
  );

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        start(async () => {
          const res = await saveSiteSettingsAction(v);
          setMsg(res.ok ? { tone: "ok", text: "Saved. The website now shows these details." } : { tone: "error", text: res.error });
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
      }}
    >
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <SitePreview
        v={v}
        set={set}
        media={media}
        menuPages={menuPages}
        onLogo={(m) => {
          setMedia((c) => ({ ...c, [m.id]: m }));
          set({ logoMediaId: m.id });
        }}
      />

      <details className="rounded-[6px] border border-line bg-surface">
        <summary className="font-ui cursor-pointer px-4 py-3 text-sm font-semibold text-ink">Prefer fields to typing on the preview? Edit the name, logo, contact details and hours as a form</summary>
        <div className="space-y-6 border-t border-line p-4">

      <Card className="space-y-4">
        <h2 className="font-display text-xl font-bold text-ink">Name and logo</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <TextField label="Library name" value={v.name} onChange={(x) => set({ name: x })} maxLength={120} />
          <TextField label="Institute" value={v.institute} onChange={(x) => set({ institute: x })} maxLength={160} />
          <TextField label="Tagline" value={v.tagline} onChange={(x) => set({ tagline: x })} maxLength={160} />
        </div>
        <div className="max-w-md">
          <MediaField
            label="Logo (optional)"
            value={v.logoMediaId}
            media={media}
            onChange={(m) => {
              if (m) setMedia((c) => ({ ...c, [m.id]: m }));
              set({ logoMediaId: m?.id ?? null });
            }}
          />
          <p className="mt-1 text-sm text-muted">Shown on the dark header. A wide logo with a transparent or dark background works best. Without one, the standard logo is used.</p>
        </div>
      </Card>

      <Card className="space-y-4">
        <h2 className="font-display text-xl font-bold text-ink">Contact details</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <TextField label="Email" type="email" value={v.email} onChange={(x) => set({ email: x })} maxLength={200} />
          <TextField label="Phone" type="tel" value={v.phone} onChange={(x) => set({ phone: x })} maxLength={60} />
        </div>
        <AreaField label="Address (one line per row)" value={v.address.join("\n")} onChange={(x) => set({ address: x.split("\n").slice(0, 8) })} rows={4} maxLength={800} />
      </Card>

      <Card className="space-y-4">
        <h2 className="font-display text-xl font-bold text-ink">Opening hours</h2>
        <Repeater
          label="Rows"
          itemName="row"
          addLabel="Add a row"
          items={v.hours}
          max={10}
          onChange={(hours) => set({ hours })}
          makeNew={() => ({ days: "", time: "" })}
          summary={(h) => `${h.days} ${h.time}`.trim()}
          render={(h, p) => (
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Days" value={h.days} onChange={(x) => p({ days: x })} maxLength={80} />
              <TextField label="Time" value={h.time} onChange={(x) => p({ time: x })} maxLength={80} />
            </div>
          )}
        />
      </Card>

        </div>
      </details>

      <Card className="space-y-4">
        <h2 className="font-display text-xl font-bold text-ink">Catalogue and remote access</h2>
        <TextField
          label="Catalogue search address"
          value={v.opacSearchUrl}
          onChange={(x) => set({ opacSearchUrl: x })}
          maxLength={2000}
          inputMode="url"
          hint="The search box on the home page sends the visitor's words to this address as ?q=... in a new tab."
        />
        <TextField label="Remote access address" value={v.remoteAccessUrl} onChange={(x) => set({ remoteAccessUrl: x })} maxLength={2000} inputMode="url" />
      </Card>

      <Card className="space-y-4">
        <h2 className="font-display text-xl font-bold text-ink">Menu bar</h2>
        <p className="text-sm text-muted">
          The menu bar shows Home, then every published page marked to show in the menu (change the order in the website editor), then the extra links below, then Departments.
        </p>
        {linkRepeater("Extra menu links", "link", "menuLinks", 12, "Add a menu link")}
        {linkRepeater("Links in the orange strip at the very top", "link", "topLinks", 6, "Add a top link")}
      </Card>

      <Card className="space-y-4">
        <h2 className="font-display text-xl font-bold text-ink">Footer</h2>
        <TextField label="Footer text" value={v.footerText} onChange={(x) => set({ footerText: x })} maxLength={300} hint="A line shown at the bottom, next to the copyright." />
        {linkRepeater("Footer links", "link", "footerLinks", 16, "Add a footer link")}
        {linkRepeater("Social links", "link", "social", 8, "Add a social link")}
      </Card>

      <div className="sticky bottom-0 -mx-1 flex items-center gap-3 border-t border-line bg-paper px-1 py-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save site settings"}
        </Button>
        <span className="text-sm text-muted" aria-live="polite">
          Changes show on the website as soon as you save.
        </span>
      </div>
    </form>
  );
}
