"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";
import { getLocale } from "@/i18n";

type Gis = {
  accounts: {
    id: {
      initialize: (o: { client_id: string; callback: (r: { credential: string }) => void }) => void;
      renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
    };
  };
};

/** Кнопка «Войти через Google» (Google Identity Services). Показывается, только если задан client id. */
export function GoogleButton({ onCredential }: { onCredential: (credential: string) => void }) {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const ref = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const g = (window as unknown as { google?: Gis }).google;
    if (!clientId || !loaded || !g || !ref.current) return;
    g.accounts.id.initialize({ client_id: clientId, callback: (r) => onCredential(r.credential) });
    g.accounts.id.renderButton(ref.current, { theme: "outline", size: "large", locale: getLocale(), width: 280 });
  }, [clientId, loaded, onCredential]);

  if (!clientId) return null;
  return (
    <>
      <Script src="https://accounts.google.com/gsi/client" onLoad={() => setLoaded(true)} />
      <div ref={ref} className="flex justify-center" />
    </>
  );
}
