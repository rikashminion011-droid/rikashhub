"use client";

import { FileText, ImagePlus, Loader2, Paperclip, X } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { CameraButton } from "@/components/shared/camera-capture";
import { Button } from "@/components/ui/button";
import { uploadFileAction } from "../actions";
import { MAX_FILE_BYTES, fileUrl } from "../model";

/** A photo made small enough to keep: at most `side` pixels across, as JPEG. Anything that is not a photo stays as it is. */
export async function shrinkPhoto(file: File, side = 1600): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, side / Math.max(picture.width, picture.height));
    if (scale === 1 && file.size < 600_000 && file.type !== "image/heic") return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    const draw = canvas.getContext("2d")!;
    draw.fillStyle = "#fff";
    draw.fillRect(0, 0, canvas.width, canvas.height);
    draw.drawImage(picture, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

/** Pictures (and PDFs, with `documents`) kept with a record: add from the device or the camera, see them, take one off. */
export function FilesField({ value, onChange, documents = false, types = {}, onKnown }: { value: string[]; onChange: (ids: string[]) => void; documents?: boolean; /** What each file already saved is, for PDFs. */ types?: Record<string, { name: string; mime: string }>; /** Told about each file added. */ onKnown?: (files: Record<string, { name: string; mime: string }>) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [known, setKnown] = useState(types);
  async function add(files: File[]) {
    setBusy(true);
    let ids = value;
    for (const original of files) {
      const file = await shrinkPhoto(original);
      if (file.size > MAX_FILE_BYTES) {
        toast.error(`${original.name} is too large. The most is 2.5 MB.`);
        continue;
      }
      const form = new FormData();
      form.set("file", file);
      const r = await uploadFileAction(form).catch(() => ({ ok: false as const, error: "Not uploaded. Check the internet and try again." }));
      if (!r.ok) {
        toast.error(r.error);
        continue;
      }
      ids = [...ids, r.id];
      setKnown((k) => ({ ...k, [r.id]: { name: r.name, mime: r.mime } }));
      onKnown?.({ [r.id]: { name: r.name, mime: r.mime } });
      onChange(ids);
    }
    setBusy(false);
  }
  return (
    <div className="space-y-2">
      {value.length ? (
        <ul className="flex flex-wrap gap-2">
          {value.map((id, n) => (
            <li key={id} className="relative">
              <a href={fileUrl(id)} target="_blank" rel="noopener noreferrer" className="flex size-20 items-center justify-center overflow-hidden rounded-lg border bg-muted">
                {known[id]?.mime === "application/pdf" ? (
                  <span className="flex flex-col items-center gap-1 p-1 text-center text-[10px] break-all">
                    <FileText className="size-6" aria-hidden /> <span className="line-clamp-2">{known[id].name}</span>
                  </span>
                ) : (
                  <Image src={fileUrl(id)} alt={`Picture ${n + 1}`} width={80} height={80} unoptimized className="size-full object-cover" />
                )}
              </a>
              <button type="button" aria-label={`Remove file ${n + 1}`} onClick={() => onChange(value.filter((x) => x !== id))} className="absolute -top-1.5 -right-1.5 flex size-6 items-center justify-center rounded-full border bg-background shadow-sm hover:text-destructive">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <input
        ref={input}
        type="file"
        multiple
        accept={documents ? "image/*,application/pdf" : "image/*"}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void add(files);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 className="animate-spin" /> : documents ? <Paperclip /> : <ImagePlus />} {documents ? "Add files" : "Add pictures"}
        </Button>
        <CameraButton onPhoto={(f) => void add([f])} />
      </div>
    </div>
  );
}
