import { Suspense } from "react";
import LoginContent from "./login-content";

export default function LoginPage() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-neutral-50">
      <Suspense fallback={<LoginSkeleton />}>
        <LoginContent />
      </Suspense>
    </main>
  );
}

function LoginSkeleton() {
  return (
    <div className="bg-white rounded-2xl shadow-sm border border-neutral-200 p-8 max-w-sm w-full mx-4 text-center space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-neutral-900">
          Accés preview
        </h1>
        <p className="mt-2 text-sm text-neutral-500">
          Exclusiu per a membres del canal de Telegram.
        </p>
      </div>
      <div className="h-10" />
    </div>
  );
}
