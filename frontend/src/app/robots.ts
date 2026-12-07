import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/meta";

// Личные страницы (кабинет, экзамен, отчёты, разборы) поисковикам не нужны; они ещё и закрыты noindex в своих layout.
export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = await siteUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/admin",
        "/auth/",
        "/dashboard",
        "/profile",
        "/consent",
        "/mock/",
        "/report/",
        "/practice/review/",
        "/practice/writing/check/",
      ],
    },
    sitemap: new URL("/sitemap.xml", base).toString(),
  };
}
