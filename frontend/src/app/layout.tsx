import type { Metadata, Viewport } from "next";
import { Inter, Nunito } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { getRequestLocale, getT } from "@/i18n/server";
import { AuthProvider } from "@/lib/auth";
import { BottomNav, Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { LocaleProvider } from "@/components/LocaleProvider";
import { siteUrl } from "@/lib/meta";

const OG_LOCALE = { ru: "ru_RU", kk: "kk_KZ", en: "en_GB" } as const;

// Разделы задают только свой заголовок (layout.tsx через sectionMetadata) — вкладка «Практика · Speakmo».
// Картинка превью — opengraph-image.png рядом: её видно, когда ссылку пересылают в Telegram/WhatsApp.
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const locale = await getRequestLocale();
  const name = t("app.name");
  const title = `${name} — ${t("landing.title")}`;
  return {
    metadataBase: await siteUrl(),
    title: { default: title, template: `%s · ${name}` },
    description: t("meta.description"),
    applicationName: name,
    openGraph: { type: "website", siteName: name, title, description: t("meta.description"), locale: OG_LOCALE[locale] },
    twitter: { card: "summary_large_image" },
  };
}

// Nunito — мягкие округлые заголовки (дружелюбно, «учебно»), Inter — спокойный читаемый текст. Оба с кириллицей.
const heading = Nunito({ subsets: ["latin", "cyrillic"], weight: ["700", "800"], variable: "--font-heading" });
const text = Inter({ subsets: ["latin", "cyrillic"], variable: "--font-text" });

export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: "#f7f4ee" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getRequestLocale();
  return (
    // suppressHydrationWarning: скрипт Telegram дописывает CSS-переменные в <html> до гидрации
    <html lang={locale} className={`h-full antialiased ${heading.variable} ${text.variable}`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col">
        {/* SDK Telegram Mini App; вне Telegram ничего не делает */}
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        <LocaleProvider locale={locale}>
          <AuthProvider>
            <Header />
            {children}
            <Footer />
            <BottomNav />
          </AuthProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
