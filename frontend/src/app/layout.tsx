import type { Metadata } from "next";
import {
  Cormorant_Garamond,
  DM_Sans,
  Michroma,
  Oswald,
  Playfair_Display,
  Roboto_Mono,
  Space_Grotesk,
} from "next/font/google";
import type { ReactNode } from "react";

import AgentWidget from "../components/AgentWidget";
import DeliveryNotification from "../components/DeliveryNotification";
import AuthProvider from "../components/AuthProvider";
import IntroScreen from "../components/IntroScreen";
import InteractionFeedback from "../components/InteractionFeedback";
import ScrollReveal from "../components/ScrollReveal";
import ToastProvider from "../components/ToastProvider";

import "react-toastify/dist/ReactToastify.css";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "ZENϕ - Loja online de moda",
    template: "%s | ZENϕ",
  },
  icons: {
    icon: "/icon.svg",
  },
};

const michroma = Michroma({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-michroma",
  display: "swap",
});

const robotoMono = Roboto_Mono({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-roboto-mono",
  display: "swap",
});

const playfairDisplay = Playfair_Display({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-playfair-display",
  display: "swap",
});

const oswald = Oswald({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-oswald",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const cormorantGaramond = Cormorant_Garamond({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-cormorant-garamond",
  display: "swap",
});

const dmSans = DM_Sans({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});

const themeScript = `(function(){try{var stored=localStorage.getItem("zenphi-theme");var isDark=stored?stored==="dark":true;document.documentElement.classList.toggle("dark",isDark);}catch(error){document.documentElement.classList.add("dark");}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="pt-br"
      className={`${michroma.variable} ${robotoMono.variable} ${playfairDisplay.variable} ${oswald.variable} ${spaceGrotesk.variable} ${cormorantGaramond.variable} ${dmSans.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <IntroScreen />
        <AuthProvider />
        <DeliveryNotification />
        <InteractionFeedback />
        <ScrollReveal />
        <ToastProvider />
        <AgentWidget />
        {children}
      </body>
    </html>
  );
}
