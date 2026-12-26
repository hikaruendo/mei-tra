import { createContext, useContext } from 'react';

/** `forward` for going on or saying yes, `back` for going back, closing or leaving. */
export type ButtonSound = 'forward' | 'back';

/** Apart from its provider, so that a button can be used without the audio module. */
export const ButtonSoundContext = createContext<(sound: ButtonSound) => void>(() => undefined);

export const useButtonSound = () => useContext(ButtonSoundContext);
