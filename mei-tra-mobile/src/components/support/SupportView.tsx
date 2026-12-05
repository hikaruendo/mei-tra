import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Crypto from 'expo-crypto';
import Constants from 'expo-constants';
import type {
  SupportCapabilities,
  SupportConversation,
} from '@meitra/contracts/support';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { getLocale, t } from '@/i18n';
import { supportApi } from '@/lib/support-api';
import { colors } from '@/theme/colors';
import { Button } from '@/components/ui/Button';
export function SupportView(props: {
  screen?: 'help' | 'room';
  mode?: 'normal' | 'pro';
}) {
  const { user } = useAuth();
  return user ? <SupportSession key={user.id} {...props} /> : null;
}
function SupportSession({
  screen = 'help',
  mode,
}: {
  screen?: 'help' | 'room';
  mode?: 'normal' | 'pro';
}) {
  useLocale();
  const locale = getLocale();
  const { user, getAccessToken } = useAuth();
  const [cap, setCap] = useState<SupportCapabilities | null>(null);
  const [list, setList] = useState<SupportConversation[]>([]);
  const [current, setCurrent] = useState<SupportConversation | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const mutation = useRef(0);
  const consentPending = useRef(false);
  const [busy, setBusy] = useState(false);
  const selected = useRef<string | null>(null);
  const pending = useRef<{
    id: string;
    requestId: string;
    body: string;
  } | null>(null);
  const alive = useRef(true);
  const token = useCallback(async () => {
    const value = await getAccessToken();
    if (!value) throw new Error('session');
    return value;
  }, [getAccessToken]);
  useEffect(() => {
    let active = true;
    alive.current = true;
    void token()
      .then(async (v) => {
        const c = await supportApi.capabilities(v);
        const rows = await supportApi.list(v);
        if (active) {
          setCap(c);
          setList(rows);
        }
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      alive.current = false;
    };
  }, [token, user?.id]);
  useEffect(() => {
    if (!current?.id) return;
    let active = true;
    const id = current.id;
    const controller = new AbortController();
    const refresh = () => {
      if (consentPending.current) return;
      const revision = mutation.current;
      if (AppState.currentState !== 'active') return;
      void token()
        .then((v) => supportApi.get(id, v, controller.signal))
        .then((c) => {
          if (
            active &&
            selected.current === id &&
            mutation.current === revision
          )
            setCurrent(c);
        })
        .catch(() => undefined);
    };
    const timer = setInterval(refresh, 2000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      active = false;
      controller.abort();
      clearInterval(timer);
      sub.remove();
    };
  }, [current?.id, token]);
  const choose = async (id: string) => {
    if (busy) return;
    selected.current = id;
    setCurrent(null);
    setSelecting(true);
    setError(false);
    pending.current = null;
    setText('');
    try {
      const c = await supportApi.get(id, await token());
      if (alive.current && selected.current === id) setCurrent(c);
    } catch {
      if (alive.current) setError(true);
    } finally {
      if (alive.current && selected.current === id) setSelecting(false);
    }
  };
  const send = async () => {
    if (busy || selecting || !text.trim()) return;
    setBusy(true);
    setError(false);
    try {
      if (!pending.current || pending.current.body !== text)
        pending.current = {
          id: selected.current ?? Crypto.randomUUID(),
          requestId: Crypto.randomUUID(),
          body: text,
        };
      const submission = pending.current;
      selected.current = submission.id;
      const v = await token();
      const c = await supportApi.submit(
        submission.id,
        {
          requestId: submission.requestId,
          body: submission.body,
          locale,
          context: {
            screen,
            ...(mode ? { mode } : {}),
            version: Constants.expoConfig?.version || 'mobile',
          },
        },
        v,
      );
      if (!alive.current) return;
      setCurrent(c);
      setText('');
      pending.current = null;
      const rows = await supportApi.list(v);
      if (alive.current) setList(rows);
    } catch {
      if (alive.current) setError(true);
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const consent = async (allowed: boolean) => {
    if (!current || consentPending.current) return;
    const id = current.id;
    const before = current.comparisonAllowed;
    consentPending.current = true;
    mutation.current++;
    setConsentBusy(true);
    setCurrent((value) =>
      value?.id === id ? { ...value, comparisonAllowed: allowed } : value,
    );
    try {
      const value = await supportApi.consent(id, allowed, await token());
      if (alive.current && selected.current === id) setCurrent(value);
    } catch {
      if (alive.current && selected.current === id) {
        setCurrent((value) =>
          value?.id === id ? { ...value, comparisonAllowed: before } : value,
        );
        setError(true);
      }
    } finally {
      mutation.current++;
      consentPending.current = false;
      setConsentBusy(false);
    }
  };
  return (
    <View style={styles.wrap}>
      <Text style={styles.text}>{t('support.disclosure')}</Text>
      <Text style={styles.hint}>{t('support.retention')}</Text>
      <Button variant="ghost" onPress={() => setPrivacyOpen(!privacyOpen)}>
        {t('support.privacyTitle')}
      </Button>
      {privacyOpen &&
        [0, 1, 2, 3].map((i) => (
          <Text key={i} style={styles.hint}>
            {t(`support.privacyParagraphs.${i}`)}
          </Text>
        ))}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {t('support.error')}
        </Text>
      ) : null}
      <Button
        variant="secondary"
        disabled={busy}
        onPress={() => {
          setSelecting(false);
          selected.current = null;
          setCurrent(null);
          pending.current = null;
          setText('');
        }}
      >
        {t('support.new')}
      </Button>
      {list.map((c) => (
        <Button
          key={c.id}
          disabled={busy}
          variant="ghost"
          onPress={() => void choose(c.id)}
        >{`${new Date(c.createdAt).toLocaleDateString(locale)} · ${t(`support.status.${c.status}`)}`}</Button>
      ))}
      {!cap ? (
        <Text style={styles.hint}>{t('support.loading')}</Text>
      ) : !cap.available ? (
        <Text style={styles.hint}>{t('support.unavailable')}</Text>
      ) : null}
      {current?.messages?.map((m) => (
        <View key={m.id} style={styles.message}>
          <Text style={styles.text}>{m.body}</Text>
          <Text
            style={styles.hint}
          >{`${t('support.received')} · ${new Date(m.createdAt).toLocaleString(locale)}`}</Text>
          <Text style={styles.reply}>
            {m.answer
              ? `${t('support.aiLabel')}：${m.answer}`
              : t(
                  m.state === 'pending' || m.state === 'running'
                    ? 'support.waiting'
                    : 'support.noAnswer',
                )}
          </Text>
        </View>
      ))}
      {current ? (
        <View style={styles.consent}>
          <Switch
            accessibilityLabel={t('support.consent')}
            value={current.comparisonAllowed}
            disabled={consentBusy}
            onValueChange={(allowed) => void consent(allowed)}
          />
          <Text style={styles.text}>{t('support.consent')}</Text>
        </View>
      ) : null}
      {cap?.available ? (
        <>
          <Text style={styles.text}>{t('support.message')}</Text>
          <TextInput
            accessibilityLabel={t('support.message')}
            multiline
            maxLength={8000}
            value={text}
            onChangeText={setText}
            editable={!busy && !selecting}
            style={styles.input}
          />
          <Button
            disabled={busy || selecting || !text.trim()}
            onPress={() => void send()}
          >
            {t(busy ? 'support.sending' : 'support.send')}
          </Button>
        </>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  wrap: { gap: 14, padding: 16 },
  text: { color: colors.text, fontSize: 16, lineHeight: 24, flexShrink: 1 },
  hint: { color: colors.textMuted, fontSize: 14, lineHeight: 22 },
  error: { color: colors.dangerText, fontSize: 15 },
  input: {
    minHeight: 120,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 14,
    color: colors.text,
    backgroundColor: colors.panelStrong,
    fontSize: 16,
    textAlignVertical: 'top',
  },
  message: {
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 14,
  },
  reply: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 25,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  consent: { flexDirection: 'row', gap: 12, alignItems: 'center' },
});
