import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClassRescue — Daily Timetable Repair",
  description:
    "Repair today's class schedule without clashes, explain every change, and share student notices.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900 overflow-x-hidden">
        {children}
      </body>
    </html>
  );
}
