// apps/web/src/app/layout.tsx
import "./globals.css";
import WalletProvider from "@/providers/WalletProvider";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Card Clash",
  description: "PvP WHOT — Safe & Risk modes on TON",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <WalletProvider>{children}</WalletProvider>
      </body>
    </html>
  );
}

