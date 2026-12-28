"use client"

import { useEffect } from "react"
import { Toaster as Sonner, toast, useSonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

// Success messages must be gone within 4 seconds. Sonner's own timer pauses while the pointer is over the message or the
// tab is in the background, so this one closes them regardless. It leaves room for the closing animation.
const SUCCESS_MS = 3500

const CloseAfterLimit = ({ id }: { id: string | number }) => {
  useEffect(() => {
    const timer = setTimeout(() => toast.dismiss(id), SUCCESS_MS)
    return () => clearTimeout(timer)
  }, [id])
  return null
}

const SuccessLimit = () => {
  const { toasts } = useSonner()
  return toasts.filter((t) => t.type === "success").map((t) => <CloseAfterLimit key={t.id} id={t.id} />)
}

const Toaster = ({ ...props }: ToasterProps) => {
  // The app is always light.
  const theme = "light"

  return (
    <>
      <SuccessLimit />
      <Sonner
        theme={theme as ToasterProps["theme"]}
        className="toaster group"
        icons={{
          success: (
            <CircleCheckIcon className="size-4" />
          ),
          info: (
            <InfoIcon className="size-4" />
          ),
          warning: (
            <TriangleAlertIcon className="size-4" />
          ),
          error: (
            <OctagonXIcon className="size-4" />
          ),
          loading: (
            <Loader2Icon className="size-4 animate-spin" />
          ),
        }}
        style={
          {
            "--normal-bg": "var(--popover)",
            "--normal-text": "var(--popover-foreground)",
            "--normal-border": "var(--border)",
            "--border-radius": "var(--radius)",
          } as React.CSSProperties
        }
        toastOptions={{
          classNames: {
            toast: "cn-toast",
          },
        }}
        {...props}
      />
    </>
  )
}

export { Toaster }
