import { sectionMetadata } from "@/lib/meta";

export const generateMetadata = sectionMetadata("mic.title");

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
