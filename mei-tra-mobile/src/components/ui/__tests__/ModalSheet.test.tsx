import React from 'react';
import {
  Modal,
  KeyboardAvoidingView,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

import { ModalSheet } from '../ModalSheet';

interface RendererHandle {
  root: {
    findByProps: (props: Record<string, unknown>) => {
      props: { style?: StyleProp<ViewStyle> };
    };
    findAllByProps: (
      props: Record<string, unknown>,
    ) => { props: { style?: StyleProp<ViewStyle> } }[];
    findByType: (type: unknown) => {
      props: { onRequestClose: () => void };
    };
  };
  toJSON: () => unknown;
}

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));

describe('ModalSheet', () => {
  it('renders the shared sheet and delegates the native close request', () => {
    const onClose = jest.fn();
    let renderer!: RendererHandle;

    act(() => {
      renderer = TestRenderer.create(
        <ModalSheet
          closeLabel="Close"
          onClose={onClose}
          testID="test-sheet"
          title="Chat"
          visible
        >
          <Text>Messages</Text>
        </ModalSheet>,
      ) as unknown as RendererHandle;
    });

    expect(renderer.root.findByProps({ testID: 'test-sheet' })).toBeDefined();
    expect(JSON.stringify(renderer.toJSON())).toContain('Messages');
    expect(
      StyleSheet.flatten(
        renderer.root.findByProps({ testID: 'modal-sheet-close' }).props.style,
      ),
    ).toMatchObject({ minHeight: 44 });

    act(() => renderer.root.findByType(Modal).props.onRequestClose());
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

it('keeps the chat above the keyboard and the home indicator inside its native modal', async () => {
  let renderer!: RendererHandle;
  await act(async () => {
    renderer = TestRenderer.create(
      <ModalSheet
        avoidKeyboard
        closeLabel="Close"
        onClose={jest.fn()}
        testID="chat-sheet"
        title="Chat"
        visible
      >
        <Text>Messages and composer</Text>
      </ModalSheet>,
    ) as unknown as RendererHandle;
  });
  const sheet = StyleSheet.flatten(
    renderer.root
      .findAllByProps({ testID: 'chat-sheet' })
      .find((node) => node.props.style)?.props.style,
  );
  expect(sheet?.paddingBottom).toBeGreaterThanOrEqual(34);
  expect(renderer.root.findByType(KeyboardAvoidingView).props).toMatchObject({
    enabled: true,
    behavior: 'padding',
    keyboardVerticalOffset: 0,
  });
});
