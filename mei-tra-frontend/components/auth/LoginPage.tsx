"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { useAuth } from "@/hooks/useAuth";
import { useRouter } from "@/i18n/routing";
import { AuthForm } from "./AuthForm";
import styles from "./LoginPage.module.scss";

export function LoginPage({
  returnTo,
  failed = false,
}: {
  returnTo: string;
  failed?: boolean;
}) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const t = useTranslations("auth");
  const signedIn = Boolean(user && !user.isAnonymous);

  useEffect(() => {
    if (!loading && signedIn) {
      router.replace(returnTo);
      router.refresh();
    }
  }, [loading, signedIn, returnTo, router]);

  if (loading || signedIn) return <p role="status">{t("processing")}</p>;

  return (
    <section className={styles.login}>
      <h1>{t("login")}</h1>
      <p>{t("browserLoginHint")}</p>
      {failed && <p role="alert">{t("unexpectedError")}</p>}
      <AuthForm mode="signin" returnTo={returnTo} />
    </section>
  );
}
