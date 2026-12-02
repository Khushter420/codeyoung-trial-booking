import { render, screen } from "@testing-library/react";
import App from "./App";

test("renders booking flow and zone selector", () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ date:"2026-12-02", timezone:"UTC", slots:[], alternatives:[] }), {
    status:200, headers:{ "Content-Type":"application/json" }
  });
  render(<App />);
  expect(screen.getByText("Choose a trial class")).toBeTruthy();
  expect(screen.getByRole("combobox", { name:"Time zone" })).toBeTruthy();
});
