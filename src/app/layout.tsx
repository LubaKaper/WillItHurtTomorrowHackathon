import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tomorrow Hurts Least",
  description:
    "Where will tomorrow hurt the least? NYC ZIP code pain index based on late-night noise complaints.",
  openGraph: {
    title: "Tomorrow Hurts Least",
    description: "Where will tomorrow hurt the least?",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="bg-gray-950 text-white min-h-screen antialiased">
        {children}
      </body>
    </html>
  );
}
