import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

interface Snack {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
}
type Show = (text: string, action?: Snack['action']) => void;

const SnackContext = createContext<Show>(() => {});
/** Show a short message at the bottom, with one action such as Undo. */
export const useSnack = () => useContext(SnackContext);

let nextId = 1;

export function SnackHost({ children }: { children: ReactNode }) {
  const [snack, setSnack] = useState<Snack>();
  const show = useCallback<Show>((text, action) => setSnack({ id: nextId++, text, action }), []);
  useEffect(() => {
    if (!snack) return;
    // Longer with an action: there has to be time to read it and to reach Undo.
    const timer = setTimeout(() => setSnack(undefined), snack.action ? 7000 : 3500);
    return () => clearTimeout(timer);
  }, [snack]);
  const value = useMemo(() => show, [show]);
  return (
    <SnackContext.Provider value={value}>
      {children}
      <div role="status" aria-live="polite">
        {snack && (
          <div key={snack.id} className="snack">
            <span>{snack.text}</span>
            {snack.action && (
              <button
                onClick={() => {
                  snack.action!.run();
                  setSnack(undefined);
                }}
              >
                {snack.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </SnackContext.Provider>
  );
}
