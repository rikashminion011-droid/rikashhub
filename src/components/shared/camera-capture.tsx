"use client";

import { Camera, Loader2, RefreshCw, SwitchCamera } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/**
 * Take a photo with the device camera. Opens a live view (back camera first on phones) and returns the shot as a JPEG file.
 * Where the browser can't show the camera (no permission, no camera, or an old browser) it falls back to the phone's own
 * camera app through a file input with `capture`.
 */
export function CameraButton({ onPhoto, label = "Take photo", className }: { onPhoto: (file: File) => void; label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const fallback = useRef<HTMLInputElement>(null);
  const canStream = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

  return (
    <>
      <input
        ref={fallback}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPhoto(f);
          e.target.value = "";
        }}
      />
      <Button type="button" variant="outline" size="sm" className={className} onClick={() => (canStream ? setOpen(true) : fallback.current?.click())}>
        <Camera /> {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-xl">
          {open ? (
            <LiveCamera
              onPhoto={(f) => {
                setOpen(false);
                onPhoto(f);
              }}
              onFail={() => {
                setOpen(false);
                fallback.current?.click();
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

function LiveCamera({ onPhoto, onFail }: { onPhoto: (file: File) => void; onFail: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [state, setState] = useState<"starting" | "live" | "error">("starting");
  const [error, setError] = useState<string | null>(null);
  const [shot, setShot] = useState<{ url: string; file: File } | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => undefined);
        }
        setState("live");
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setState("error");
        setError(e instanceof DOMException && e.name === "NotAllowedError" ? "Camera permission was refused. Allow the camera for this site in the browser, or use the phone's camera app instead." : "No camera could be opened on this device.");
      });
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [facing]);

  useEffect(() => () => void (shot && URL.revokeObjectURL(shot.url)), [shot]);

  function take() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" });
        setShot({ url: URL.createObjectURL(blob), file });
      },
      "image/jpeg",
      0.88,
    );
  }

  return (
    <div className="space-y-3">
      <DialogHeader>
        <DialogTitle>Take a photo</DialogTitle>
        <DialogDescription>Hold the receipt or product inside the frame.</DialogDescription>
      </DialogHeader>
      <div className="relative overflow-hidden rounded-lg bg-black">
        {shot ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local preview of the photo just taken
          <img src={shot.url} alt="The photo just taken" className="max-h-[60dvh] w-full object-contain" />
        ) : (
          <video ref={video} playsInline muted className="max-h-[60dvh] w-full object-contain" aria-label="Camera view" />
        )}
        {state === "starting" && !shot ? (
          <div className="absolute inset-0 flex items-center justify-center text-white">
            <Loader2 className="size-6 animate-spin" />
          </div>
        ) : null}
      </div>
      {state === "error" ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
          <Button type="button" onClick={onFail}>
            <Camera /> Use the camera app
          </Button>
        </div>
      ) : shot ? (
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setShot(null)}>
            <RefreshCw /> Retake
          </Button>
          <Button type="button" onClick={() => onPhoto(shot.file)}>
            Use photo
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setState("starting");
              setFacing((f) => (f === "environment" ? "user" : "environment"));
            }}
            aria-label="Switch camera"
          >
            <SwitchCamera /> Switch
          </Button>
          <Button type="button" size="lg" onClick={take} disabled={state !== "live"}>
            <Camera /> Capture
          </Button>
        </div>
      )}
    </div>
  );
}
