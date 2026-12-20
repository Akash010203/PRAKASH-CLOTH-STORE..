import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";
import Link from "next/link";
import AppleSignInButton from "@/components/AppleSignInButton";

export default function SignInPage() {
  return (
    <main className="min-h-screen bg-blushSoft flex flex-col items-center justify-center p-4 gap-4">
      <Link href="/" className="text-xs font-semibold uppercase tracking-widest text-charcoal/70 hover:text-charcoal">
        ← Back to Prakash Cloth Store
      </Link>
      <Suspense fallback={<div className="text-sm text-charcoal/60">Loading sign in...</div>}>
        <SignIn />
      </Suspense>
      <AppleSignInButton
        label="Continue with Apple ID"
        className="px-5 py-2.5 rounded-xl bg-charcoal text-white hover:opacity-90 text-xs shadow"
      />
    </main>
  );
}
