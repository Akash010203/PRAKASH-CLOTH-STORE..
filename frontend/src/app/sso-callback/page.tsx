"use client";

import { Suspense } from "react";
import { HandleSSOCallback } from "@clerk/nextjs";
import { useRouter } from "next/navigation";

function SSOCallbackInner() {
  const router = useRouter();

  return (
    <HandleSSOCallback
      navigateToApp={({ decorateUrl }) => {
        const destination = decorateUrl("/");
        if (destination.startsWith("http")) {
          window.location.href = destination;
          return;
        }
        router.push(destination);
      }}
      navigateToSignIn={() => router.push("/sign-in")}
      navigateToSignUp={() => router.push("/sign-up")}
    />
  );
}

export default function SSOCallbackPage() {
  return (
    <main className="min-h-screen bg-blushSoft flex items-center justify-center p-4 text-sm text-charcoal">
      <Suspense fallback={<div>Completing sign in...</div>}>
        <SSOCallbackInner />
      </Suspense>
    </main>
  );
}
