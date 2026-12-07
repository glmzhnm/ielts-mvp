import { sectionMetadata } from "@/lib/meta";

export const generateMetadata = sectionMetadata({ text: "IELTS Writing" }, { noindex: true });

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
