import { normalizeHandSortDirection } from '@meitra/game-client/hand-order';
import { normalizeFontSizePreset } from '@meitra/game-client/font-size';
import { FontSizeContext } from './FontSizeContext';
import { HandSortContext } from './HandSortContext';
import { CardDesignContext } from '@/context/CardDesignContext';
import { normalizeCardDesign } from '@meitra/game-client/card-art';
import type { Session, User } from '@supabase/supabase-js';
import type { UserProfileDto } from '@meitra/contracts/profile';
import { makeRedirectUri } from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  AccountDeletionError,
  deleteAccountRequest,
} from '@/lib/account-api';
import {
  completeOAuthCallback,
  createLatestAccessTokenGetter,
} from '@/lib/auth-session';
import { subscribeAppLifecycle } from '@/lib/app-lifecycle';
import {
  clearLocalNotificationRegistration,
  unregisterPushToken,
} from '@/lib/notifications';
import { roomStorage } from '@/lib/room-storage';
import {
  fetchPlayerProfile,
  fetchPlayerProfileWithRetry,
} from '@/lib/profile-api';
import {
  cleanupAfterAccountDeletion,
  cleanupBeforeLocalSignOut,
} from '@/lib/session-cleanup';
import { clearLocalAuthSession, supabase } from '@/lib/supabase';
import { signInWithAppleIdToken } from '@/lib/apple-sign-in';
import { trackEvent } from '@/lib/analytics';
import {
  normalizeGuestName,
  randomGuestNumber,
} from '@meitra/game-client/guest-name';
import type { MobileAuthUser, MobileUserProfile } from '@/types/auth';
import { t } from '@/i18n';

WebBrowser.maybeCompleteAuthSession();

interface AuthResult {
  error: string | null;
  emailConfirmationRequired?: boolean;
  cancelled?: boolean;
}

interface AuthContextValue {
  user: MobileAuthUser | null;
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (
    email: string,
    password: string,
    displayName: string,
  ) => Promise<AuthResult>;
  signInWithGoogle: () => Promise<AuthResult>;
  signInWithApple: () => Promise<AuthResult>;
  signInAnonymously: (displayName?: string) => Promise<AuthResult>;
  upgradeAccount: (email: string, password: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ error: AccountDeletionError | null }>;
  getAccessToken: () => Promise<string | null>;
  refreshProfile: (savedProfile?: UserProfileDto) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const mapProfile = (
  record: Awaited<ReturnType<typeof fetchPlayerProfile>>,
): MobileUserProfile => {
  return {
    cardDesign: normalizeCardDesign(record.preferences.cardDesign),
    defaultPointsToWin: record.preferences.defaultPointsToWin,
    fontSize: record.preferences.fontSize,
    gameLogLearningEnabled: record.preferences.gameLogLearningEnabled !== false,
    handSortDirection: normalizeHandSortDirection(record.preferences.handSortDirection),
    displayName: record.displayName,
    gamesPlayed: record.gamesPlayed,
    gamesWon: record.gamesWon,
    totalScore: record.totalScore,
    username: record.username,
    avatarUrl: record.avatarUrl,
    sound:
      typeof record.preferences.sound === 'boolean'
        ? record.preferences.sound
        : true,
    startPlayerAnimation:
      typeof record.preferences.startPlayerAnimation === 'boolean'
        ? record.preferences.startPlayerAnimation
        : true,
  };
};

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<MobileAuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const mountedRef = useRef(true);
  const profileRequestRef = useRef(0);
  const authenticatedUserIdRef = useRef<string | null>(null);

  const loadProfile = useCallback(async (authUser: User, accessToken: string) => {
    const requestId = ++profileRequestRef.current;
    try {
      const profile = await fetchPlayerProfileWithRetry(
        authUser.id,
        accessToken,
      );

      if (!mountedRef.current || requestId !== profileRequestRef.current) {
        return;
      }

      setUser({
        id: authUser.id,
        email: authUser.email,
        isAnonymous: authUser.is_anonymous ?? false,
        profile: mapProfile(profile),
      });
    } catch (error) {
      if (mountedRef.current && requestId === profileRequestRef.current) {
        console.warn('[Auth] Failed to load profile:', error);
      }
    }
  }, []);

  const getAccessToken = useMemo(
    () =>
      createLatestAccessTokenGetter(supabase.auth, (nextSession) => {
        if (mountedRef.current) setSession(nextSession);
      }),
    [],
  );

  useEffect(() => {
    let active = true;
    mountedRef.current = true;

    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.warn('[Auth] Failed to restore session:', error.message);
        }

        authenticatedUserIdRef.current = data.session?.user.id ?? null;
        setSession(data.session);
        if (data.session?.user) {
          setUser({
            id: data.session.user.id,
            email: data.session.user.email,
            isAnonymous: data.session.user.is_anonymous ?? false,
            profile: null,
          });
          void loadProfile(data.session.user, data.session.access_token);
        } else {
          setUser(null);
        }
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (!active) return;
        console.warn('[Auth] Failed to restore session:', error);
        authenticatedUserIdRef.current = null;
        setSession(null);
        setUser(null);
        setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authenticatedUserIdRef.current = nextSession?.user.id ?? null;
      setSession(nextSession);

      if (nextSession?.user) {
        setUser((current) => ({
          id: nextSession.user.id,
          email: nextSession.user.email,
          isAnonymous: nextSession.user.is_anonymous ?? false,
          profile:
            current?.id === nextSession.user.id ? current.profile : null,
        }));
        void loadProfile(nextSession.user, nextSession.access_token);
      } else {
        profileRequestRef.current += 1;
        setUser(null);
      }

      setLoading(false);
    });

    return () => {
      active = false;
      mountedRef.current = false;
      authenticatedUserIdRef.current = null;
      profileRequestRef.current += 1;
      subscription.unsubscribe();
    };
  }, [loadProfile]);

  useEffect(
    () =>
      subscribeAppLifecycle((snapshot, previous) => {
        const becameAvailable =
          snapshot.appState === 'active' &&
          snapshot.isOnline &&
          (previous.appState !== 'active' || !previous.isOnline);
        if (becameAvailable) {
          const authUser = session?.user;
          void getAccessToken().then((accessToken) => {
            if (
              accessToken &&
              authUser &&
              authUser.id === authenticatedUserIdRef.current &&
              !user?.profile
            ) {
              return loadProfile(authUser, accessToken);
            }
          });
        }
      }),
    [getAccessToken, loadProfile, session?.user, user?.profile],
  );

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (!error) void trackEvent({ name: 'login', params: { method: 'email' } });
    return { error: error?.message ?? null };
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, displayName: string) => {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            display_name: displayName.trim(),
            locale: 'ja',
          },
        },
      });

      // Supabase answers an already-registered address with a user that has no identities and no error.
      if (!error && data.user?.identities?.length)
        void trackEvent({ name: 'sign_up', params: { method: 'email' } });
      return {
        error: error?.message ?? null,
        emailConfirmationRequired: Boolean(data.user && !data.session),
      };
    },
    [],
  );

  const signInWithGoogle = useCallback(async () => {
    const redirectTo = makeRedirectUri({
      scheme: 'meitra',
      path: 'auth/callback',
    });
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        scopes: 'openid email profile',
      },
    });

    if (error || !data.url) {
      return { error: error?.message ?? t('auth.googleStartFailed') };
    }

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success') {
      return {
        error: result.type === 'cancel' ? null : t('auth.googleFailed'),
        cancelled: result.type === 'cancel',
      };
    }

    const callback = await completeOAuthCallback(result.url, supabase.auth);
    if (!callback.error) void trackEvent({ name: 'login', params: { method: 'google' } });
    return { error: callback.error };
  }, []);

  const signInWithApple = useCallback(async () => {
    const result = await signInWithAppleIdToken();
    if (!result.error && !result.cancelled) {
      void trackEvent({ name: 'login', params: { method: 'apple' } });
      try {
        const { data } = await supabase.auth.getUser();
        const accessToken = await getAccessToken();
        if (data.user && accessToken) await loadProfile(data.user, accessToken);
      } catch (profileError) {
        console.warn('[Auth] Failed to refresh Apple profile:', profileError);
      }
    }
    return result;
  }, [getAccessToken, loadProfile]);

  const signInAnonymously = useCallback(async (displayName?: string) => {
    // display_name lands in raw_user_meta_data, which the handle_new_user
    // trigger uses when creating the user_profiles row. Normalized rather than
    // passed through: a blank or over-long name makes that trigger fail, and it
    // swallows the error, leaving an auth user with no profile to sign in with.
    const { error } = await supabase.auth.signInAnonymously({
      options: {
        data: {
          display_name: normalizeGuestName(
            displayName ?? '',
            t('auth.guestName', { number: randomGuestNumber() }),
          ),
          locale: 'ja',
        },
      },
    });

    if (!error) void trackEvent({ name: 'login', params: { method: 'guest' } });
    return { error: error?.message ?? null };
  }, []);

  const upgradeAccount = useCallback(
    async (email: string, password: string) => {
      // Attaches email+password to the anonymous user, keeping the same user id
      // (and therefore the profile/stats). The email must be confirmed via the
      // link Supabase sends before it can be used to sign in.
      const { data, error } = await supabase.auth.updateUser({
        email: email.trim(),
        password,
      });

      // Supabase reports a taken address in English; the person hitting it
      // already has an account, so say that in the app's language instead.
      const message =
        error?.code === 'email_exists'
          ? t('auth.emailAlreadyRegistered')
          : (error?.message ?? null);

      if (!error) void trackEvent({ name: 'sign_up', params: { method: 'upgrade' } });
      // Supabase parks the address in new_email until the link is clicked; when
      // confirmations are disabled the address applies immediately instead.
      return {
        error: message,
        emailConfirmationRequired: Boolean(data?.user?.new_email),
      };
    },
    [],
  );

  const signOut = useCallback(async () => {
    try {
      await cleanupBeforeLocalSignOut({
        getAccessToken,
        unregisterPushToken,
        clearRoom: roomStorage.clear,
        signOut: () => supabase.auth.signOut({ scope: 'local' }).then(() => undefined),
      });
    } finally {
      profileRequestRef.current += 1;
      authenticatedUserIdRef.current = null;
      setSession(null);
      setUser(null);
    }
  }, [getAccessToken]);

  const deleteAccount = useCallback(async () => {
    if (!user) {
      return {
        error: new AccountDeletionError(
          'unauthorized',
          t('auth.sessionExpired'),
          401,
        ),
      };
    }

    try {
      await deleteAccountRequest(user.id, await getAccessToken());
      await cleanupAfterAccountDeletion({
        clearLocalNotificationRegistration,
        clearRoom: roomStorage.clear,
        clearLocalSession: clearLocalAuthSession,
      });
      profileRequestRef.current += 1;
      authenticatedUserIdRef.current = null;
      setSession(null);
      setUser(null);
      return { error: null };
    } catch (error) {
      if (error instanceof AccountDeletionError) return { error };
      return {
        error: new AccountDeletionError(
          'server',
          t('account.deleteFailed'),
        ),
      };
    }
  }, [getAccessToken, user]);

  const refreshProfile = useCallback(async (savedProfile?: UserProfileDto) => {
    if (savedProfile) {
      if (!mountedRef.current || savedProfile.id !== authenticatedUserIdRef.current) return;
      // 保存前に開始した取得結果で、保存済みのプロフィールを上書きしない。
      profileRequestRef.current += 1;
      setUser((current) => current?.id === savedProfile.id
        ? { ...current, profile: mapProfile(savedProfile) }
        : current);
      return;
    }
    const { data } = await supabase.auth.getUser();
    const accessToken = await getAccessToken();
    if (data?.user && accessToken) {
      await loadProfile(data.user, accessToken);
    }
  }, [getAccessToken, loadProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      session,
      loading,
      signIn,
      signUp,
      signInWithGoogle,
      signInWithApple,
      signInAnonymously,
      upgradeAccount,
      signOut,
      deleteAccount,
      getAccessToken,
      refreshProfile,
    }),
    [
      getAccessToken,
      loading,
      refreshProfile,
      session,
      signIn,
      signInAnonymously,
      signInWithGoogle,
      signInWithApple,
      signOut,
      signUp,
      upgradeAccount,
      user,
      deleteAccount,
    ],
  );

  return (
    <AuthContext.Provider value={value}>
      <CardDesignContext.Provider value={normalizeCardDesign(user?.profile?.cardDesign)}>
        <HandSortContext.Provider value={normalizeHandSortDirection(user?.profile?.handSortDirection)}>
          <FontSizeContext.Provider value={normalizeFontSizePreset(user?.profile?.fontSize)}>
            {children}
          </FontSizeContext.Provider>
        </HandSortContext.Provider>
      </CardDesignContext.Provider>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth must be used inside AuthProvider');
  }

  return value;
}
