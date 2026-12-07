import { sectionMetadata } from "@/lib/meta";

export const generateMetadata = sectionMetadata("about.title");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
