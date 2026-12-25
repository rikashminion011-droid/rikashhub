"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/sonner";
import { RegisterApp } from "@/features/install-app/register-app";

let browserQueryClient: QueryClient | undefined;

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: 1 } },
  });
}

function getQueryClient() {
  // A fresh client per server render keeps requests isolated; the browser reuses one.
  if (typeof window === "undefined") return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    // The app is always light, so no theme provider (its inline script also made React warn).
    <QueryClientProvider client={getQueryClient()}>
      {children}
      <RegisterApp />
      <Toaster position="top-right" />
    </QueryClientProvider>
  );
}
