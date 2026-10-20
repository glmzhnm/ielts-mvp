import type { Metadata, Viewport } from "next";
import { Inter, Nunito } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { t } from "@/i18n";
import { AuthProvider } from "@/lib/auth";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";

export const metadata: Metadata = {
  title: t("app.name"),
  description: "Пробный экзамен IELTS Speaking с ИИ-экзаменатором",
};

// Nunito — мягкие округлые заголовки (дружелюбно, «учебно»), Inter — спокойный читаемый текст. Оба с кириллицей.
const heading = Nunito({ subsets: ["latin", "cyrillic"], weight: ["700", "800"], variable: "--font-heading" });
const text = Inter({ subsets: ["latin", "cyrillic"], variable: "--font-text" });

export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: "#f7f4ee" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: скрипт Telegram дописывает CSS-переменные в <html> до гидрации
    <html lang="ru" className={`h-full antialiased ${heading.variable} ${text.variable}`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col">
        {/* SDK Telegram Mini App; вне Telegram ничего не делает */}
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
        <AuthProvider>
          <Header />
          {children}
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
