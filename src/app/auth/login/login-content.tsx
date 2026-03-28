"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";

const ERROR_MESSAGES: Record<string, string> = {
  expired: "El link ha caducat. Torna a intentar-ho.",
  not_member: "Has de ser membre del canal de Telegram per accedir a la preview.",
  bot_not_started: "Primer obre el bot a Telegram, envia /start, i torna a intentar-ho.",
  replayed: "Aquest link ja ha estat usat. Torna a fer login.",
  csrf: "Error de seguretat. Torna a intentar-ho.",
  server_error: "Error intern del servidor. Torna a intentar-ho.",
};

export default function LoginContent() {
  const containerRef = useRef<HTMLDivElement>(null);
  const scriptInjected = useRef(false);
  const searchParams = useSearchParams();
  const error = searchParams.get("error");

  useEffect(() => {
    // Guard against React 19 Strict Mode double-mount
    if (scriptInjected.current || !containerRef.current) return;
    scriptInjected.current = true;

    const botUsername = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL;
    if (!botUsername || !appUrl) return;

    const script = document.createElement("script");
    script.src = "https://telegram.org/js/telegram-widget.js?22";
    script.async = true;
    script.setAttribute("data-telegram-login", botUsername);
    script.setAttribute("data-size", "large");
    script.setAttribute("data-auth-url", `${appUrl}/api/auth/telegram/callback`);
    script.setAttribute("data-request-access", "write");
    containerRef.current.appendChild(script);

    return () => {
      scriptInjected.current = false;
      if (containerRef.current) {
        containerRef.current.innerHTML = "";
      }
    };
  }, []);

  const channelUrl = process.env.NEXT_PUBLIC_TELEGRAM_CHANNEL
    ? `https://t.me/${process.env.NEXT_PUBLIC_TELEGRAM_CHANNEL}`
    : null;

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 p-8 w-full text-center space-y-5">
      <div>
        <p className="text-sm font-medium text-neutral-700">Accés preview</p>
        <p className="mt-1 text-xs text-neutral-400">
          Exclusiu per a membres del canal de Telegram.
        </p>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">
          {ERROR_MESSAGES[error] ?? "Error desconegut. Torna a intentar-ho."}
        </p>
      )}

      <div ref={containerRef} className="flex justify-center min-h-[40px]" />

      {channelUrl && (
        <p className="text-xs text-neutral-400">
          Encara no ets membre?{" "}
          <a
            href={channelUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#E8342E] underline underline-offset-2"
          >
            Uneix-te al canal →
          </a>
        </p>
      )}
    </div>
  );
}
