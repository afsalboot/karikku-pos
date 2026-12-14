import { Inter, Kaushan_Script, Outfit } from "next/font/google";
import { themeScript } from "@/lib/theme";
import NativeBridge from "@/components/native/native-bridge";
import LaunchSplash, { launchSplashScript } from "@/components/native/launch-splash";
import "./globals.css";

// Inter for reading, Outfit for headings and money.
const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});
const outfit = Outfit({
  subsets: ["latin"],
  display: "swap",
  weight: ["500", "600", "700"],
  variable: "--font-outfit",
});
// Only the receipt's "Thank you!" uses it.
const kaushan = Kaushan_Script({
  subsets: ["latin"],
  display: "swap",
  weight: "400",
  variable: "--font-kaushan",
});

export const metadata = {
  title: "Karikku POS",
  icons: { apple: "/apple-touch-icon.png" },
  description:
    "Juice shop billing, sales, expenses, and daily business management.",
};

export const viewport = {
  // Edge to edge: the app pads its own bars with env(safe-area-inset-*).
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#16201b" },
  ],
};

export default function RootLayout({ children }) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={`${inter.variable} ${outfit.variable} ${kaushan.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: launchSplashScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <LaunchSplash />
        <NativeBridge />
        {children}
      </body>
    </html>
  );
}
