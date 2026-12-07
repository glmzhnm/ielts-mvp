import { sectionMetadata } from "@/lib/meta";

export const generateMetadata = sectionMetadata("consent.title", { noindex: true });

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
