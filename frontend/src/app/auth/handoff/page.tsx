import { TokenExchange } from "@/components/TokenExchange";

export default function HandoffPage() {
  return <TokenExchange endpoint="/api/auth/handoff/redeem" />;
}
