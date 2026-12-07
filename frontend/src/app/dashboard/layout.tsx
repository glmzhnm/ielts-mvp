import { sectionMetadata } from "@/lib/meta";

export const generateMetadata = sectionMetadata("nav.dashboard", { noindex: true });

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
