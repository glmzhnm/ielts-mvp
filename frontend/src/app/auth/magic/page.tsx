import { TokenExchange } from "@/components/TokenExchange";

export default function MagicPage() {
  return <TokenExchange endpoint="/api/auth/email/verify" />;
}
