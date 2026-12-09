import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { Linking } from 'react-native';
import { SupportAdminLink } from '../SupportAdminLink';
import { SettingsLinkRow } from '@/components/settings/SettingsScaffold';
let mockOperator = false;
let mockLocale = 'ja';
jest.mock('@/hooks/useSupportAccess', () => ({ useSupportAccess: () => ({ operator: mockOperator, available: true }) }));
jest.mock('@/context/LocaleContext', () => ({ useLocale: () => ({ locale: mockLocale }) }));
jest.mock('@/components/settings/SettingsScaffold', () => ({ SettingsLinkRow: () => null }));
jest.mock('@/lib/config', () => ({ config: { publicWebBaseUrl: 'https://meitra.kando1.com' } }));
type Renderer = { root: { findAllByType: (type: unknown) => { props: { onPress: () => void } }[] }; unmount: () => void; toJSON: () => unknown };
let view: Renderer;
afterEach(async () => { await act(async () => view?.unmount()); jest.restoreAllMocks(); });
it.each([false, true])('only displays the entry for operator=%s', async operator => {
  mockOperator = operator;
  await act(async () => { view = TestRenderer.create(<SupportAdminLink />) as unknown as Renderer; });
  expect(view.root.findAllByType(SettingsLinkRow)).toHaveLength(operator ? 1 : 0);
});
it.each(['ja', 'en'])('opens browser login without app credentials (%s)', async locale => {
  mockLocale = locale;
  mockOperator = true;
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await act(async () => { view = TestRenderer.create(<SupportAdminLink />) as unknown as Renderer; });
  await act(async () => view.root.findAllByType(SettingsLinkRow)[0].props.onPress());
  expect(open).toHaveBeenCalledWith(`https://meitra.kando1.com/${locale}/auth/login?next=%2Fsupport%2Fadmin`);
});
it('shows an error if the browser cannot open', async () => {
  mockOperator = true;
  jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('unavailable'));
  await act(async () => { view = TestRenderer.create(<SupportAdminLink />) as unknown as Renderer; });
  await act(async () => view.root.findAllByType(SettingsLinkRow)[0].props.onPress());
  expect(JSON.stringify(view.toJSON())).toContain('alert');
});
