"use client";

import { SignInButton } from "@clerk/nextjs";
import { Authenticated, AuthLoading, Unauthenticated, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@convex/_generated/api";
import { Badge, Button, Empty, Loading, Logo } from "@/components/ui";
import { CATEGORY_ICON, CATEGORY_LABEL } from "@/lib/labels";

export default function Home() {
  // Public query: returns name + category only, never owners or ids.
  const tools = useQuery(api.tools.publicList);

  return (
    <div className="mx-auto max-w-5xl px-5">
      <header className="flex items-center justify-between py-5">
        <Logo />
        <AuthButton />
      </header>

      <section className="py-14 text-center sm:py-20">
        <p className="mb-4 inline-block rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          Your neighborhood tool library
        </p>
        <h1 className="mx-auto max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
          Borrow what you need.
          <br />
          <span className="text-emerald-600">Lend what you don&apos;t.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-stone-600">
          A drill you use twice a year, a tent that waits in the garage. List it once, lend it to the people next
          door, and get reminders when it&apos;s time to bring it back.
        </p>
        <div className="mt-8 flex justify-center">
          <AuthButton large />
        </div>
      </section>

      <section className="pb-20">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Available right now</h2>
          {tools && <span className="text-sm text-stone-500">{tools.length} tools</span>}
        </div>
        {tools === undefined ? (
          <Loading />
        ) : tools.length === 0 ? (
          <Empty>No tools listed yet. Be the first to lend one.</Empty>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((t, i) => (
              <li key={`${t.name}-${i}`} className="flex items-center gap-3 rounded-xl border border-stone-200 bg-white p-4">
                <span className="text-2xl" aria-hidden>
                  {CATEGORY_ICON[t.category]}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium">{t.name}</p>
                  <Badge>{CATEGORY_LABEL[t.category]}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function AuthButton({ large = false }: { large?: boolean }) {
  const size = large ? "px-5 py-2.5 text-base" : "";
  return (
    <>
      <AuthLoading>
        <Button disabled className={size}>
          …
        </Button>
      </AuthLoading>
      <Unauthenticated>
        <SignInButton mode="modal" forceRedirectUrl="/app">
          <Button className={size}>Sign in to lend or borrow</Button>
        </SignInButton>
      </Unauthenticated>
      <Authenticated>
        <Link href="/app">
          <Button className={size}>Open LendLoop →</Button>
        </Link>
      </Authenticated>
    </>
  );
}
