import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FocusFlow",
  description: "Organize tarefas, anotações e sessões de foco.",
  manifest: "/manifest.webmanifest",
  applicationName: "FocusFlow",
  appleWebApp: { capable: true, title: "FocusFlow", statusBarStyle: "default" },
  icons: { icon: "/icon.svg", apple: "/apple-icon.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
