import { sectionMetadata } from "@/lib/meta";

export const generateMetadata = sectionMetadata("nav.practice");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
