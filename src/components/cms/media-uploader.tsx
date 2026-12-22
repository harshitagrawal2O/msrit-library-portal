"use client";

import { useId, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { Alert, Button, Field, Input } from "@/components/ui";
import type { MediaInfo } from "@/lib/cms/render-ctx";

/** Upload one file to the media library (/dashboard/media/upload). The server checks type, size, content and virus scan. */
export function MediaUploader({ onUploaded, accept }: { onUploaded: (m: MediaInfo) => void; accept?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [isImage, setIsImage] = useState(true);
  const [decorative, setDecorative] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const id = useId();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setDone(null);
    const form = new FormData(e.currentTarget);
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) {
      setError("Choose a file first.");
      return;
    }
    if (decorative) form.set("decorative", "1");
    setBusy(true);
    try {
      const res = await fetch("/dashboard/media/upload", { method: "POST", body: form });
      const body = (await res.json().catch(() => null)) as { ok: boolean; error?: string; media?: MediaInfo } | null;
      if (!res.ok || !body?.ok || !body.media) {
        setError(body?.error ?? "The upload failed. Check your connection and try again.");
      } else {
        setDone(`Uploaded "${body.media.name}".`);
        onUploaded(body.media);
        (e.target as HTMLFormElement).reset();
        setIsImage(true);
        setDecorative(false);
      }
    } catch {
      setError("The upload failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3" encType="multipart/form-data">
      <Field label="File" htmlFor={`${id}-file`} hint="Pictures (JPG, PNG, WebP, GIF), PDF documents or MP4 video. Pictures are resized and compressed for you.">
        <input
          ref={fileRef}
          id={`${id}-file`}
          name="file"
          type="file"
          required
          accept={accept ?? "image/jpeg,image/png,image/webp,image/gif,application/pdf,video/mp4"}
          onChange={(e) => setIsImage(!e.target.files?.[0] || e.target.files[0].type.startsWith("image/"))}
          className="block w-full text-sm file:mr-3 file:min-h-10 file:rounded-[4px] file:border file:border-line-strong file:bg-paper-2 file:px-3 file:font-semibold file:text-ink"
        />
      </Field>
      {isImage && (
        <>
          <Field label="Describe the picture" htmlFor={`${id}-alt`} hint="A few words for people who cannot see it, for example: Reading hall with students at tables.">
            <Input id={`${id}-alt`} name="alt" maxLength={300} disabled={decorative} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={decorative} onChange={(e) => setDecorative(e.target.checked)} className="size-4" />
            This picture is only decoration, it needs no description
          </label>
        </>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      {done && <Alert tone="ok">{done}</Alert>}
      <Button type="submit" disabled={busy}>
        <Upload aria-hidden className="size-4" />
        {busy ? "Uploading..." : "Upload"}
      </Button>
    </form>
  );
}
