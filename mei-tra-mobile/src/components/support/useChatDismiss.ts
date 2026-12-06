import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';
// Native default; Expo resolves the .web adapter for browsers.
export function useChatDismiss(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close.current();
      return true;
    });
    return () => sub.remove();
  }, [open]);
}
