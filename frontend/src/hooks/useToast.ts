import { useEffect, useState } from "react";

/** A single short-lived message: `[message, show]`. */
export function useToast(durationMs = 4000) {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), durationMs);
    return () => clearTimeout(t);
  }, [message, durationMs]);
  return [message, setMessage] as const;
}
