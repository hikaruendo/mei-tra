import { createContext, useCallback, useContext, useState, type PropsWithChildren } from 'react';

/** A view the tutorial can measure in window coordinates. */
export interface TutorialAnchorNode {
  measureInWindow: (
    callback: (x: number, y: number, width: number, height: number) => void,
  ) => void;
}

/**
 * Anchor ids: `field`, `blow`, `score`, `takenCount`, `negri`, `settlement`, `seat:<seatId>` and
 * `card:<card>` for each card in the player's hand.
 */
export type TutorialAnchors = Map<string, TutorialAnchorNode>;

const TutorialAnchorContext = createContext<TutorialAnchors | null>(null);

export function TutorialAnchorProvider({ children }: PropsWithChildren) {
  const [anchors] = useState<TutorialAnchors>(() => new Map());
  return (
    <TutorialAnchorContext.Provider value={anchors}>{children}</TutorialAnchorContext.Provider>
  );
}

export const useTutorialAnchors = () => useContext(TutorialAnchorContext);

/**
 * A ref that records the view under `id` while the tutorial is open. Outside
 * the tutorial there is no provider and the ref records nothing.
 */
export function useTutorialAnchor(id: string) {
  const anchors = useContext(TutorialAnchorContext);
  return useCallback(
    (node: TutorialAnchorNode | null) => {
      if (!anchors) return;
      if (node) anchors.set(id, node);
      else anchors.delete(id);
    },
    [anchors, id],
  );
}

type AnchorRef = (node: TutorialAnchorNode | null) => void;

const refCache = new WeakMap<TutorialAnchors, Map<string, AnchorRef>>();

function anchorRefFor(anchors: TutorialAnchors, id: string): AnchorRef {
  let refs = refCache.get(anchors);
  if (!refs) {
    refs = new Map();
    refCache.set(anchors, refs);
  }
  let ref = refs.get(id);
  if (!ref) {
    ref = (node) => {
      if (node) anchors.set(id, node);
      else anchors.delete(id);
    };
    refs.set(id, ref);
  }
  return ref;
}

const noAnchor = () => undefined;

/**
 * Like useTutorialAnchor, for views drawn in a loop: returns the ref for an id,
 * the same function each time for the same id.
 */
export function useTutorialAnchorRefs(): (id: string) => AnchorRef | undefined {
  const anchors = useContext(TutorialAnchorContext);
  return anchors ? (id: string) => anchorRefFor(anchors, id) : noAnchor;
}
