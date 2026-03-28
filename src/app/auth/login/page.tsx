import { Suspense } from "react";
import LoginContent from "./login-content";

export default function LoginPage() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 px-4">
      <div className="w-full max-w-sm space-y-8">
        {/* Brand */}
        <div className="text-center space-y-3">
          <img src="/logo-full.svg" alt="Menjometre" className="h-10 mx-auto" />
          <p className="text-sm text-neutral-500 leading-snug">
            On van els teus impostos?
            <br />
            <span className="text-neutral-400 text-xs">Dades obertes i auditables.</span>
          </p>
        </div>

        {/* Login card */}
        <Suspense fallback={<LoginSkeleton />}>
          <LoginContent />
        </Suspense>
      </div>
    </main>
  );
}

function LoginSkeleton() {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 p-8 w-full text-center space-y-6">
      <div>
        <p className="text-sm font-medium text-neutral-700">Accés preview</p>
        <p className="mt-1 text-xs text-neutral-400">
          Exclusiu per a membres del canal de Telegram.
        </p>
      </div>
      <div className="h-10" />
    </div>
  );
}
