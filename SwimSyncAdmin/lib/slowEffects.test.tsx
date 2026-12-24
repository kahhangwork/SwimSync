import { render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { expect, it, vi } from "vitest";

it.runIf(process.env.SLOW_EFFECTS)("text shows before the page's next request goes out, or the slowed-down run proves nothing", async () => {
  const request = vi.fn();
  function Page() {
    const [ready, setReady] = useState(false);
    useEffect(() => {
      const timer = setTimeout(() => setReady(true), 5);
      return () => clearTimeout(timer);
    }, []);
    useEffect(() => {
      if (ready) request();
    }, [ready]);
    return ready ? <p>Ready</p> : null;
  }
  render(<Page />);
  await screen.findByText("Ready");
  expect(request).not.toHaveBeenCalled();
  await vi.waitFor(() => expect(request).toHaveBeenCalled());
});
