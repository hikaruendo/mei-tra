import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Crypto from 'expo-crypto';
import Constants from 'expo-constants';
import type {
  SupportCapabilities,
  SupportConversation,
  SupportConversationPage,
} from '@meitra/contracts/support';
import { useAuth } from '@/context/AuthContext';
import { useLocale } from '@/context/LocaleContext';
import { getLocale, t as translate } from '@/i18n';
import { supportApi } from '@/lib/support-api';
import { colors } from '@/theme/colors';
import { Button } from '@/components/ui/Button';
import { SupportSendButton } from './SupportSendButton';
type Props = {
  active?: boolean;
  onClose?: () => void;
};
type Pending = { id: string; requestId: string; body: string };
export function SupportView(props: Props) {
  const { user } = useAuth();
  return user ? <SupportSession key={user.id} {...props} /> : null;
}
function SupportSession({ active = true, onClose }: Props) {
  useLocale();
  const locale = getLocale();
  const router = useRouter();
  const t = (key: string) => translate(`support.${key}`);
  const { getAccessToken } = useAuth();
  const feed = useRef<ScrollView>(null);
  const follow = useRef(true);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [comparisonOpen, setComparisonOpen] = useState(false);
  const [cap, setCap] = useState<SupportCapabilities | null>(null);
  const [view, setView] = useState<'new' | 'history' | 'thread'>('new');
  const [page, setPage] = useState<SupportConversationPage | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const historyFlight = useRef(false);
  const [current, setCurrent] = useState<SupportConversation | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState<'sent' | 'consentSaved' | null>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [consentBusy, setConsentBusy] = useState(false);
  const mutation = useRef(0);
  const consentPending = useRef(false);
  const selected = useRef<string | null>(null);
  const drafts = useRef(new Map<string, string>());
  const pending = useRef(new Map<string, Pending>());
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
      .then((v) => supportApi.capabilities(v))
      .then((c) => {
        if (active) setCap(c);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
      alive.current = false;
    };
  }, [token]);
  useEffect(() => {
    if (!active || view !== 'thread' || !current?.id) return;
    let listening = true;
    const id = current.id;
    const controller = new AbortController();
    const refresh = () => {
      if (
        consentPending.current ||
        sending.current ||
        AppState.currentState !== 'active'
      )
        return;
      const revision = mutation.current;
      void token()
        .then((v) => supportApi.get(id, v, controller.signal))
        .then((c) => {
          if (
            listening &&
            selected.current === id &&
            mutation.current === revision
          )
            setCurrent(c);
        })
        .catch(() => undefined);
    };
    const timer = setInterval(refresh, 2000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      listening = false;
      controller.abort();
      clearInterval(timer);
      subscription.remove();
    };
  }, [active, view, current?.id, token]);
  const loadHistory = async (more = false) => {
    if (historyFlight.current) return;
    const cursor = more ? page?.nextCursor : null;
    if (more && !cursor) return;
    historyFlight.current = true;
    setHistoryBusy(true);
    setError(false);
    try {
      const next = await supportApi.list(await token(), cursor);
      if (alive.current)
        setPage((previous) =>
          more && previous
            ? {
                ...next,
                conversations: [
                  ...previous.conversations,
                  ...next.conversations.filter(
                    (c) =>
                      !previous.conversations.some((old) => old.id === c.id),
                  ),
                ],
              }
            : next,
        );
    } catch {
      if (alive.current) setError(true);
    } finally {
      historyFlight.current = false;
      if (alive.current) setHistoryBusy(false);
    }
  };
  const navigate = (next: 'new' | 'history' | 'thread') => {
    setView(next);
    follow.current = true;
  };
  const startNew = () => {
    if (sending.current) return;
    selected.current = null;
    setCurrent(null);
    setSelecting(false);
    navigate('new');
    setText(drafts.current.get('new') || '');
    setError(false);
    setNotice(null);
  };
  const showHistory = () => {
    if (sending.current) return;
    selected.current = null;
    setCurrent(null);
    setSelecting(false);
    navigate('history');
    setError(false);
    setNotice(null);
    void loadHistory();
  };
  const choose = async (id: string) => {
    if (sending.current) return;
    selected.current = id;
    setCurrent(null);
    setSelecting(true);
    navigate('thread');
    setText(drafts.current.get(id) || '');
    setError(false);
    setNotice(null);
    try {
      const c = await supportApi.get(id, await token());
      if (alive.current && selected.current === id) setCurrent(c);
    } catch {
      if (alive.current && selected.current === id) setError(true);
    } finally {
      if (alive.current && selected.current === id) setSelecting(false);
    }
  };
  const changeText = (value: string) => {
    drafts.current.set(selected.current ?? 'new', value);
    setText(value);
  };
  const send = async () => {
    if (
      sending.current ||
      selecting ||
      !text.trim() ||
      (current && !current.owned)
    )
      return;
    const draftKey = selected.current ?? 'new';
    follow.current = true;
    sending.current = true;
    setBusy(true);
    setError(false);
    setNotice(null);
    mutation.current++;
    try {
      let request = pending.current.get(draftKey);
      if (!request || request.body !== text) {
        request = {
          id: selected.current ?? Crypto.randomUUID(),
          requestId: Crypto.randomUUID(),
          body: text,
        };
        pending.current.set(draftKey, request);
      }
      const c = await supportApi.submit(
        request.id,
        {
          requestId: request.requestId,
          body: request.body,
          locale,
          context: {
            screen: 'rooms',
            version: Constants.expoConfig?.version || 'mobile',
          },
        },
        await token(),
      );
      if (!alive.current) return;
      selected.current = c.id;
      setCurrent(c);
      navigate('thread');
      drafts.current.delete(draftKey);
      pending.current.delete(draftKey);
      setText('');
      setNotice('sent');
    } catch {
      if (alive.current) setError(true);
    } finally {
      sending.current = false;
      mutation.current++;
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
    setNotice(null);
    setCurrent((value) =>
      value?.id === id ? { ...value, comparisonAllowed: allowed } : value,
    );
    try {
      const c = await supportApi.consent(id, allowed, await token());
      if (alive.current && selected.current === id) {
        setCurrent(c);
        setNotice('consentSaved');
      }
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
      if (alive.current) setConsentBusy(false);
    }
  };
  return (
    <View style={styles.wrap}>
      <View style={styles.chatHeader}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={styles.heading}>
            {t(view === 'history' ? 'history' : 'title')}
          </Text>
          {onClose && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={translate('settings.back')}
              style={styles.close}
              onPress={onClose}
            >
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          )}
        </View>
        <View style={styles.tabs}>
          <Button
            variant="ghost"
            style={styles.tab}
            disabled={busy}
            onPress={startNew}
          >
            {t('write')}
          </Button>
          <Button
            variant="ghost"
            style={styles.tab}
            disabled={busy}
            onPress={showHistory}
          >
            {t('history')}
          </Button>
        </View>
      </View>
      <ScrollView
        ref={feed}
        style={styles.feed}
        contentContainerStyle={styles.feedContent}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={100}
        onScroll={({ nativeEvent: e }) => {
          follow.current =
            e.contentSize.height -
              e.contentOffset.y -
              e.layoutMeasurement.height <
            80;
        }}
        onContentSizeChange={() => {
          if (active && follow.current && view !== 'history')
            feed.current?.scrollToEnd({ animated: false });
        }}
      >
        {error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {t(!cap ? 'loadError' : 'error')}
          </Text>
        )}
        {!cap && error && (
          <Button
            variant="secondary"
            onPress={() => {
              setError(false);
              void token()
                .then((v) => supportApi.capabilities(v))
                .then((c) => {
                  if (alive.current) setCap(c);
                })
                .catch(() => {
                  if (alive.current) setError(true);
                });
            }}
          >
            {t('retry')}
          </Button>
        )}
        {notice === 'consentSaved' && (
          <Text accessibilityRole="alert" style={styles.success}>
            {t(notice)}
          </Text>
        )}
        {view === 'history' ? (
          <View style={styles.history}>
            {!page && historyBusy && (
              <Text style={styles.hint}>{t('loading')}</Text>
            )}
            {page?.conversations.length === 0 && (
              <Text style={styles.empty}>{t('emptyHistory')}</Text>
            )}
            {page?.conversations.map((c) => (
              <Pressable
                key={c.id}
                testID={`support-history-${c.id}`}
                accessibilityRole="button"
                disabled={historyBusy}
                onPress={() => void choose(c.id)}
                style={styles.historyRow}
              >
                <View style={styles.historyCopy}>
                  <Text style={styles.rowTitle} numberOfLines={2}>
                    {c.preview || t('untitled')}
                  </Text>
                  <Text style={styles.hint}>
                    {new Date(c.updatedAt).toLocaleDateString(locale)}
                  </Text>
                </View>
                <Text style={styles.chevron}>›</Text>
              </Pressable>
            ))}
            {page?.nextCursor && (
              <Button
                variant="secondary"
                disabled={historyBusy}
                onPress={() => void loadHistory(true)}
              >
                {t(historyBusy ? 'loading' : 'loadMore')}
              </Button>
            )}
          </View>
        ) : (
          <>
            {view === 'new' && (
              <View style={styles.reply}>
                <Text style={styles.messageLabel}>{t('aiLabel')}</Text>
                <Text style={styles.text}>{t('intro')}</Text>
              </View>
            )}
            {selecting && <Text style={styles.hint}>{t('loading')}</Text>}
            {current?.messages?.map((m, index, messages) => (
              <View key={m.id} style={styles.exchange}>
                <View style={styles.userBubble}>
                  <Text style={styles.text}>{m.body}</Text>
                </View>
                <Text style={styles.receipt}>
                  {t('received')} ·{' '}
                  {new Date(m.createdAt).toLocaleString(locale)}
                </Text>
                {m.answer ? (
                  <View style={styles.reply}>
                    <Text style={styles.messageLabel}>{t('aiLabel')}</Text>
                    <Text style={styles.text}>{m.answer}</Text>
                  </View>
                ) : index === messages.length - 1 ? (
                  <Text accessibilityLiveRegion="polite" style={styles.hint}>
                    {t(
                      m.state === 'pending' || m.state === 'running'
                        ? 'waiting'
                        : 'noAnswer',
                    )}
                  </Text>
                ) : null}
              </View>
            ))}
            {busy && (
              <View style={styles.exchange}>
                <View style={styles.userBubble}>
                  <Text style={styles.text}>{text}</Text>
                </View>
                <Text style={styles.hint}>{t('sending')}</Text>
              </View>
            )}
            {!cap && !error ? (
              <Text style={styles.hint}>{t('loading')}</Text>
            ) : cap && !cap.available ? (
              <Text style={styles.hint}>{t('unavailable')}</Text>
            ) : null}
            <Button
              variant="ghost"
              accessibilityState={{ expanded: privacyOpen }}
              onPress={() => setPrivacyOpen(!privacyOpen)}
            >
              {t('chatSettings')} {privacyOpen ? '−' : '+'}
            </Button>
            {privacyOpen && (
              <View style={styles.privacy}>
                {current && (
                  <>
                    <Button
                      variant="ghost"
                      accessibilityState={{ expanded: comparisonOpen }}
                      onPress={() => setComparisonOpen(!comparisonOpen)}
                    >
                      {t('comparisonSettings')} {comparisonOpen ? '−' : '+'}
                    </Button>
                    {comparisonOpen && (
                      <View style={styles.consent}>
                        <Switch
                          accessibilityLabel={t('consent')}
                          value={current.comparisonAllowed}
                          disabled={consentBusy}
                          onValueChange={(allowed) => void consent(allowed)}
                        />
                        <Text style={styles.text}>{t('consent')}</Text>
                      </View>
                    )}
                  </>
                )}
                {(['purpose', 'retention', 'comparison'] as const).map(
                  (item) => (
                    <View key={item} style={styles.privacyItem}>
                      <Text style={styles.messageLabel}>
                        {t(`dataUseSummary.${item}.title`)}
                      </Text>
                      <Text style={styles.hint}>
                        {t(`dataUseSummary.${item}.body`)}
                      </Text>
                    </View>
                  ),
                )}
                <Button
                  variant="ghost"
                  onPress={() => router.push('/settings/privacy')}
                >
                  {t('readPrivacy')}
                </Button>
              </View>
            )}
          </>
        )}
      </ScrollView>
      {cap?.available && !selecting && (view === 'new' || current?.owned) && (
        <View style={styles.composer}>
          <View style={styles.inputRow}>
            <TextInput
              accessibilityLabel={t('message')}
              multiline
              maxLength={8000}
              value={text}
              onChangeText={changeText}
              editable={!busy}
              placeholder={t('messagePlaceholder')}
              placeholderTextColor={colors.textMuted}
              style={styles.input}
            />
            <SupportSendButton
              label={t(busy ? 'sending' : 'send')}
              text={t(busy ? 'sending' : 'sendLabel')}
              loading={busy}
              disabled={busy || !text.trim()}
              onPress={() => void send()}
            />
          </View>
          <Text style={styles.disclosure}>{t('shortDisclosure')}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, minHeight: 0 },
  chatHeader: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 8,
    borderBottomWidth: 1,
    borderColor: colors.border,
  },
  feed: { flex: 1 },
  feedContent: { padding: 16, gap: 16 },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  exchange: { gap: 8 },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '90%',
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.goldSubtle,
  },
  receipt: { color: colors.textMuted, fontSize: 10, textAlign: 'right' },
  inGame: { paddingHorizontal: 16, paddingBottom: 24 },
  intro: { color: colors.textMuted, fontSize: 16, lineHeight: 24 },
  heading: {
    flex: 1,
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    gap: 8,
  },
  close: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: colors.text, fontSize: 28 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, paddingHorizontal: 6 },
  text: { color: colors.text, fontSize: 16, lineHeight: 25, flexShrink: 1 },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 21 },
  error: {
    color: colors.dangerText,
    backgroundColor: colors.dangerSubtle,
    padding: 14,
    borderRadius: 10,
    lineHeight: 23,
  },
  success: { color: colors.success, fontSize: 15, lineHeight: 23 },
  composer: {
    gap: 10,
    padding: 14,
    borderTopWidth: 1,
    borderColor: colors.border,
  },
  input: {
    minHeight: 58,
    maxHeight: 110,
    flex: 1,
    minWidth: 0,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 10,
    color: colors.text,
    backgroundColor: colors.panelStrong,
    fontSize: 16,
    lineHeight: 24,
    textAlignVertical: 'top',
  },
  count: { color: colors.textMuted, fontSize: 12, textAlign: 'right' },
  disclosure: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  message: {
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: 16,
    backgroundColor: colors.panel,
  },
  messageLabel: {
    color: colors.text,
    fontWeight: '700',
    fontSize: 15,
    lineHeight: 23,
  },
  reply: {
    gap: 8,
    padding: 12,
    borderRadius: 14,
    maxWidth: '90%',
    alignSelf: 'flex-start',
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.border,
  },
  consent: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  badge: {
    color: colors.goldStrong,
    backgroundColor: colors.goldSubtle,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    alignSelf: 'flex-start',
    fontSize: 12,
  },
  history: { gap: 12 },
  historyRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.panel,
  },
  historyCopy: { flex: 1, gap: 10 },
  rowTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
    lineHeight: 24,
  },
  rowMeta: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  chevron: { color: colors.textMuted, fontSize: 24 },
  empty: { color: colors.textMuted, paddingVertical: 28, lineHeight: 24 },
  privacyItem: { gap: 4 },
  privacy: {
    gap: 14,
    padding: 14,
    backgroundColor: colors.panel,
    borderRadius: 12,
  },
});
