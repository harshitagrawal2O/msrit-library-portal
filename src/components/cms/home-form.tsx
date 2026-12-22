"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Alert, Button, Card } from "@/components/ui";
import { saveHomeAction } from "@/lib/cms/home-actions";
import { DEFAULT_HOME, HOME_SECTION_LABELS, ICON_NAMES, homeSchema, type HomeConfig } from "@/lib/cms/home-config";
import { mediaUrl, type MediaInfo } from "@/lib/cms/render-ctx";
import { AreaField, CheckField, IconBtn, LinkField, MediaField, Repeater, SelectField, TextField } from "./fields";

const iconOptions = ICON_NAMES.map((n) => ({ value: n, label: n[0].toUpperCase() + n.slice(1) }));
const kindOptions = [
  { value: "link", label: "A link I type below" },
  { value: "opac", label: "The library catalogue (address from Site settings)" },
  { value: "remote", label: "Remote access (address from Site settings)" },
] as const;
const MEDIA_URL = /^\/files\/site\/([0-9a-f-]{36})$/i;
const idOf = (url: string) => MEDIA_URL.exec(url)?.[1] ?? null;

/** The home page editor: one form, validated with the same schema on the server, with add, remove and reorder for every list. */
export function HomeForm({ initial, media: initialMedia }: { initial: HomeConfig; media: Record<string, MediaInfo> }) {
  const [v, setV] = useState<HomeConfig>(initial);
  const [media, setMedia] = useState(initialMedia);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = <K extends keyof HomeConfig>(k: K, val: HomeConfig[K]) => setV((p) => ({ ...p, [k]: val }));
  const pick = (m: MediaInfo | null, apply: (url: string) => void) => {
    if (!m) return;
    setMedia((p) => ({ ...p, [m.id]: m }));
    apply(mediaUrl(m.id));
  };

  const save = (next: HomeConfig | null) =>
    start(async () => {
      setMsg(null);
      if (next) {
        const p = homeSchema.safeParse(next);
        if (!p.success) {
          const i = p.error.issues[0];
          const where = i.path.filter((x) => typeof x === "string").join(" > ");
          setMsg({ tone: "error", text: `${i.message}${where ? ` (${where})` : ""}` });
          return;
        }
      }
      const res = await saveHomeAction(next);
      if (res.ok && !next) setV(DEFAULT_HOME());
      setMsg(res.ok ? { tone: "ok", text: next ? "Saved. The home page now shows these changes." : "The standard home page is back." } : { tone: "error", text: res.error });
    });

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= v.sections.length) return;
    const next = [...v.sections];
    [next[i], next[j]] = [next[j], next[i]];
    set("sections", next);
  };

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save(v);
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/" target="_blank" className="font-ui text-sm font-semibold text-rose underline">
          Preview the home page (opens in a new tab)
        </Link>
        <span className="text-sm text-muted">Save first, then reload the preview.</span>
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}

      <Card>
        <h2 className="font-display mb-3 text-xl font-bold text-ink">Top of the page</h2>
        <div className="space-y-3">
          <TextField label="Heading" value={v.hero.heading} onChange={(t) => set("hero", { ...v.hero, heading: t })} maxLength={160} hint="Leave empty to use the site tagline from Site settings." />
          <AreaField label="Short introduction" value={v.hero.lead} onChange={(t) => set("hero", { ...v.hero, lead: t })} maxLength={400} hint="Leave empty for the standard sentence about the six libraries." />
          <MediaField
            label="Picture behind the heading"
            value={idOf(v.hero.imageUrl)}
            media={media}
            optional={false}
            onChange={(m) => pick(m, (url) => set("hero", { ...v.hero, imageUrl: url }))}
          />
          {!idOf(v.hero.imageUrl) && <p className="text-sm text-muted">Now showing the standard picture. Choose one from the library to replace it.</p>}
          <TextField label="Describe the picture" value={v.hero.imageAlt} onChange={(t) => set("hero", { ...v.hero, imageAlt: t })} maxLength={200} hint="Read aloud to people who cannot see the picture." />
          <Repeater
            label="Buttons under the introduction (up to 2)"
            items={v.hero.ctas}
            onChange={(ctas) => set("hero", { ...v.hero, ctas })}
            makeNew={() => ({ label: "", href: "" })}
            addLabel="Add a button"
            itemName="button"
            max={2}
            summary={(c) => c.label}
            render={(c, p) => (
              <>
                <TextField label="Button text" value={c.label} onChange={(label) => p({ label })} maxLength={60} />
                <LinkField value={c.href} onChange={(href) => p({ href })} />
              </>
            )}
          />
        </div>
      </Card>

      <Card>
        <h2 className="font-display mb-3 text-xl font-bold text-ink">Quick links</h2>
        <Repeater
          label="The big tiles below the heading"
          items={v.quickLinks}
          onChange={(quickLinks) => set("quickLinks", quickLinks)}
          makeNew={() => ({ kind: "link" as const, title: "", body: "", href: "", icon: "book" as const })}
          addLabel="Add a quick link"
          itemName="quick link"
          max={8}
          summary={(q) => q.title}
          render={(q, p) => (
            <>
              <SelectField label="Goes to" value={q.kind} onChange={(kind) => p({ kind })} options={[...kindOptions]} />
              <TextField label="Title" value={q.title} onChange={(title) => p({ title })} maxLength={80} />
              <TextField label="One line of help" value={q.body} onChange={(body) => p({ body })} maxLength={200} />
              {q.kind === "link" && <LinkField value={q.href} onChange={(href) => p({ href })} />}
              <SelectField label="Icon" value={q.icon} onChange={(icon) => p({ icon })} options={iconOptions} />
            </>
          )}
        />
      </Card>

      <Card>
        <h2 className="font-display mb-3 text-xl font-bold text-ink">Notices in the orange bar</h2>
        <Repeater
          label="Shown only when there is no current item under News and events"
          items={v.highlights}
          onChange={(highlights) => set("highlights", highlights)}
          makeNew={() => ({ title: "", body: "", href: "" })}
          addLabel="Add a notice"
          itemName="notice"
          max={8}
          summary={(h) => h.title}
          render={(h, p) => (
            <>
              <TextField label="Title" value={h.title} onChange={(title) => p({ title })} maxLength={80} />
              <TextField label="Second line" value={h.body} onChange={(body) => p({ body })} maxLength={160} />
              <LinkField value={h.href} onChange={(href) => p({ href })} />
            </>
          )}
        />
      </Card>

      <Card>
        <h2 className="font-display mb-3 text-xl font-bold text-ink">The library in numbers</h2>
        <Repeater
          label="Numbers"
          items={v.stats}
          onChange={(stats) => set("stats", stats)}
          makeNew={() => ({ value: "", label: "" })}
          addLabel="Add a number"
          itemName="number"
          max={8}
          summary={(s) => `${s.value} ${s.label}`}
          render={(s, p) => (
            <>
              <TextField label="Number or year" value={s.value} onChange={(value) => p({ value })} maxLength={24} />
              <TextField label="What it counts" value={s.label} onChange={(label) => p({ label })} maxLength={120} />
            </>
          )}
        />
      </Card>

      <Card>
        <h2 className="font-display mb-3 text-xl font-bold text-ink">Services and best practices</h2>
        <Repeater
          label="Services"
          items={v.services}
          onChange={(services) => set("services", services)}
          makeNew={() => ({ title: "", note: "", href: "", icon: "book" as const })}
          addLabel="Add a service"
          itemName="service"
          max={24}
          summary={(s) => s.title}
          render={(s, p) => (
            <>
              <TextField label="Title" value={s.title} onChange={(title) => p({ title })} maxLength={80} />
              <TextField label="Small note (optional)" value={s.note} onChange={(note) => p({ note })} maxLength={40} />
              <LinkField value={s.href} onChange={(href) => p({ href })} />
              <SelectField label="Icon" value={s.icon} onChange={(icon) => p({ icon })} options={iconOptions} />
            </>
          )}
        />
      </Card>

      <Card>
        <h2 className="font-display mb-3 text-xl font-bold text-ink">Resource highlights</h2>
        <Repeater
          label="Resources with a logo"
          items={v.resources}
          onChange={(resources) => set("resources", resources)}
          makeNew={() => ({ title: "", href: "", image: "", body: "" })}
          addLabel="Add a resource"
          itemName="resource"
          max={12}
          summary={(r) => r.title}
          render={(r, p) => (
            <>
              <TextField label="Name" value={r.title} onChange={(title) => p({ title })} maxLength={80} />
              <AreaField label="What it is" value={r.body} onChange={(body) => p({ body })} maxLength={240} rows={2} />
              <LinkField value={r.href} onChange={(href) => p({ href })} />
              <MediaField label="Logo" value={idOf(r.image)} media={media} optional={false} onChange={(m) => pick(m, (image) => p({ image }))} />
              {!idOf(r.image) && <p className="text-sm text-muted">{r.image ? "Now showing the standard logo. Choose one from the library to replace it." : "Choose a logo from the library."}</p>}
            </>
          )}
        />
      </Card>

      <Card>
        <h2 className="font-display mb-3 text-xl font-bold text-ink">Ask Sathne call-out</h2>
        <div className="space-y-3">
          <TextField label="Heading" value={v.sathne.heading} onChange={(heading) => set("sathne", { ...v.sathne, heading })} maxLength={80} />
          <AreaField label="Text" value={v.sathne.body} onChange={(body) => set("sathne", { ...v.sathne, body })} maxLength={600} rows={4} />
          <TextField label="Button text" value={v.sathne.buttonLabel} onChange={(buttonLabel) => set("sathne", { ...v.sathne, buttonLabel })} maxLength={40} />
          <Repeater
            label="Suggested questions"
            items={v.sathne.asks.map((text) => ({ text }))}
            onChange={(items) => set("sathne", { ...v.sathne, asks: items.map((i) => i.text) })}
            makeNew={() => ({ text: "" })}
            addLabel="Add a question"
            itemName="question"
            max={6}
            summary={(a) => a.text}
            render={(a, p) => <TextField label="Question" value={a.text} onChange={(text) => p({ text })} maxLength={120} />}
          />
        </div>
      </Card>

      <Card>
        <h2 className="font-display mb-1 text-xl font-bold text-ink">Order of the sections</h2>
        <p className="mb-3 text-sm text-muted">Move a section up or down, or untick it to hide it. The heading block at the top always stays first.</p>
        <ol className="space-y-2">
          {v.sections.map((s, i) => (
            <li key={s.id} className="flex items-center justify-between gap-2 rounded-[6px] border border-line bg-paper px-3 py-1">
              <CheckField
                label={`${i + 1}. ${HOME_SECTION_LABELS[s.id]}`}
                checked={s.visible}
                onChange={(visible) => set("sections", v.sections.map((x, k) => (k === i ? { ...x, visible } : x)))}
              />
              <div className="flex shrink-0">
                <IconBtn label={`Move ${HOME_SECTION_LABELS[s.id]} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp aria-hidden className="size-4" />
                </IconBtn>
                <IconBtn label={`Move ${HOME_SECTION_LABELS[s.id]} down`} disabled={i === v.sections.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown aria-hidden className="size-4" />
                </IconBtn>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving..." : "Save the home page"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() => {
            if (window.confirm("Put the home page back to the standard content? Your changes to it will be replaced.")) save(null);
          }}
        >
          Restore the standard home page
        </Button>
      </div>
    </form>
  );
}
