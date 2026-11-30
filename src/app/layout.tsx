import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: {
    default: "Summit Ridge Civil (demo) — powered by BidWorks",
    template: "%s | Summit Ridge Civil (demo)",
  },
  description:
    "Fictional demonstration construction company website and operations platform built with BidWorks.",
};

export const viewport: Viewport = { themeColor: "#1b3655", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Toaster
          position="bottom-right"
          richColors
          closeButton
          visibleToasts={4}
          duration={4500}
          toastOptions={{ className: "text-[13px]" }}
        />
      </body>
    </html>
  );
}
