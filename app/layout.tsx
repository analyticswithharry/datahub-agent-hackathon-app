import type { Metadata } from "next";
import "./globals.css";
import "./contextpilot.css";

export const metadata: Metadata = {
  title: "DataHub ContextPilot",
  description:
    "Hackathon-ready DataHub agent that finds trusted data, traces lineage, and drafts grounded outputs.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
