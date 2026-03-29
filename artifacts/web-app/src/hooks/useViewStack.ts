import { useState, useCallback } from "react";

export type ViewType =
  | { type: "home" }
  | { type: "subject"; subject: string }
  | { type: "tutor"; leconId: string; leconTitre: string; competenceLibelle: string }
  | { type: "lab"; tpFicheId: string }
  | { type: "assessment"; assessmentId: string; competenceLibelle: string; questions: unknown[] }
  | { type: "subscription" };

export function useViewStack(initial: ViewType = { type: "home" }) {
  const [stack, setStack] = useState<ViewType[]>([initial]);

  const push = useCallback((view: ViewType) => {
    setStack((s) => [...s, view]);
  }, []);

  const pop = useCallback(() => {
    setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  }, []);

  const reset = useCallback(() => {
    setStack([initial]);
  }, [initial]);

  const current = stack[stack.length - 1];
  const canGoBack = stack.length > 1;

  return { current, canGoBack, push, pop, reset };
}
