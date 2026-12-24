import { createContext, useContext } from 'react';

/** True inside a menu screen, where buttons take the ember and jade fills. */
export const MenuSurfaceContext = createContext(false);
export const useOnMenuSurface = () => useContext(MenuSurfaceContext);
