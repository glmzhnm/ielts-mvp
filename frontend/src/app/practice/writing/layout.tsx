import { sectionMetadata } from "@/lib/meta";

export const generateMetadata = sectionMetadata({ text: "IELTS Writing" });

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
