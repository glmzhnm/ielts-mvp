import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/meta";

// Публичные страницы; язык выбирается cookie/Accept-Language, поэтому у страницы один адрес на все языки.
const PAGES: { path: string; priority: number }[] = [
  { path: "/", priority: 1 },
  { path: "/practice", priority: 0.8 },
  { path: "/practice/writing", priority: 0.7 },
  { path: "/vocab", priority: 0.7 },
  { path: "/buy", priority: 0.6 },
  { path: "/about", priority: 0.4 },
  { path: "/login", priority: 0.3 },
  { path: "/legal/offer", priority: 0.2 },
  { path: "/legal/privacy", priority: 0.2 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await siteUrl();
  return PAGES.map(({ path, priority }) => ({ url: new URL(path, base).toString(), priority }));
}
