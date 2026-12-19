import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Movies & Shows Tracker",
  description: "Track the movies and TV shows I've watched and want to watch. Demo library (sample data).",
};

export const viewport: Viewport = {
  themeColor: "#171321",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-plum text-ink">{children}</body>
    </html>
  );
}
