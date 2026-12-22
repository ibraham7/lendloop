"use client";

import { RedirectToSignIn, UserButton } from "@clerk/nextjs";
import { Authenticated, AuthLoading, Unauthenticated, useConvexAuth, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@convex/_generated/api";
import { Badge, Loading, Logo } from "@/components/ui";

const NAV = [
  { href: "/app", label: "Browse" },
  { href: "/app/listings", label: "My listings" },
  { href: "/app/requests", label: "My requests" },
  { href: "/app/incoming", label: "Incoming requests" },
];

/** Makes sure the signed-in Clerk user has a Convex row before any view queries. */
function useStoreUser() {
  const { isAuthenticated } = useConvexAuth();
  const store = useMutation(api.users.store);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!isAuthenticated) return;
    let live = true;
    store().then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, [isAuthenticated, store]);
  return ready;
}

export default function AppLayout({ children }: { children: ReactNode }) {
  const ready = useStoreUser();
  return (
    <div className="min-h-screen">
      <AuthLoading>
        <Loading />
      </AuthLoading>
      <Unauthenticated>
        <RedirectToSignIn />
      </Unauthenticated>
      <Authenticated>{ready ? <Shell>{children}</Shell> : <Loading />}</Authenticated>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const me = useQuery(api.users.me);
  const pathname = usePathname();
  const incoming = useQuery(api.loans.incoming);
  const pending = incoming?.filter((l) => l.status === "pending").length ?? 0;
  const nav = me?.role === "admin" ? [...NAV, { href: "/app/admin", label: "Admin" }] : NAV;

  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-3">
          <Link href="/">
            <Logo />
          </Link>
          <div className="flex items-center gap-3">
            {me?.trustedLender && <Badge tone="green">★ Trusted Lender</Badge>}
            {me?.role === "admin" && <Badge tone="blue">Admin</Badge>}
            <UserButton />
          </div>
        </div>
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-5">
          {nav.map((item) => {
            const active = item.href === "/app" ? pathname === "/app" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium ${
                  active ? "border-emerald-600 text-emerald-700" : "border-transparent text-stone-500 hover:text-stone-800"
                }`}
              >
                {item.label}
                {item.href === "/app/incoming" && pending > 0 && (
                  <span className="ml-1.5 rounded-full bg-emerald-600 px-1.5 py-0.5 text-xs text-white">{pending}</span>
                )}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-8">{children}</main>
    </>
  );
}
