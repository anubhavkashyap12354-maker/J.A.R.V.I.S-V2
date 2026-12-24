import { useEffect, useState } from "react";
import { health } from "./client";
export function useConnection() {
  const [connected, set] = useState<boolean | null>(null);
  useEffect(() => {
    const life = new AbortController();
    async function check() {
      const result = await health(
        AbortSignal.any([life.signal, AbortSignal.timeout(1500)]),
      );
      if (!life.signal.aborted) set(result);
    }
    void check();
    const timer = setInterval(check, 2500);
    return () => {
      life.abort();
      clearInterval(timer);
    };
  }, []);
  return connected;
}
