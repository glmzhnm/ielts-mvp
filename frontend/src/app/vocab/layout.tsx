import { sectionMetadata } from "@/lib/meta";

export const generateMetadata = sectionMetadata("nav.vocab");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
