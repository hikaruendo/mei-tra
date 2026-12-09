import type { Metadata } from "next";
import { Navigation } from "@/components/layout/Navigation";
import { LoginPage } from "@/components/auth/LoginPage";
import { safeAuthReturnPath } from "@/lib/auth-return-path";
import styles from "./page.module.scss";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function LoginRoute({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string | string[];
    error?: string | string[];
  }>;
}) {
  const query = await searchParams;
  return (
    <>
      <Navigation />
      <main className={styles.main}>
        <LoginPage
          returnTo={safeAuthReturnPath(query.next)}
          failed={query.error === "auth_callback_failed"}
        />
      </main>
    </>
  );
}
