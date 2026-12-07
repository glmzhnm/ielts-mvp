import { sectionMetadata } from "@/lib/meta";

export const generateMetadata = sectionMetadata("buy.title");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
