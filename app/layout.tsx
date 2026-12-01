import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { AuthGuard } from "@/components/auth/auth-guard";
import { ToastProvider } from "@/components/ui/toast-provider";

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-grotesk",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://bidnix.io"),
  title: {
    default: "Bidnix — Auto Auction Desk & Live Bidding Platform",
    template: "%s | Bidnix",
  },
  description:
    "Search Copart inventory, calculate landed auction costs, manage dealer and broker desks, and execute live bids across web, desktop, and mobile.",
  openGraph: {
    title: "Bidnix — Auto Auction Desk & Live Bidding Platform",
    description:
      "Search Copart inventory, calculate landed auction costs, manage dealer and broker desks, and execute live bids across web, desktop, and mobile.",
    url: "https://bidnix.io",
    siteName: "Bidnix",
    type: "website",
  },
  alternates: {
    canonical: "/",
  },
};

export const viewport: Viewport = {
  themeColor: "#f7f9fc",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${spaceGrotesk.variable}`}
    >
      <body className="font-jakarta">
        <ToastProvider>
          <AuthGuard>{children}</AuthGuard>
        </ToastProvider>
      </body>
    </html>
  );
}
