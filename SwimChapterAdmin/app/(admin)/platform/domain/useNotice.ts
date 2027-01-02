
import { useState } from "react";

export function useNotice() {
  const [message, setMessage] = useState<string | null>(null);
  return { message, setMessage };
}
