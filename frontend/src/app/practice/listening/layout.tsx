import { sectionMetadata } from "@/lib/meta";

export const generateMetadata = sectionMetadata({ text: "IELTS Listening" });

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
