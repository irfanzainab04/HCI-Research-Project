import { useEffect, useState } from "react";
import { checkHealth } from "./health";

// Phase 0 placeholder: shows whether the backend is reachable.
export default function App() {
  const [status, setStatus] = useState<"checking" | "ok" | "error">("checking");

  useEffect(() => {
    checkHealth().then((ok) => setStatus(ok ? "ok" : "error"));
  }, []);

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: 32 }}>
      <h1>Dashboard Assistant Study</h1>
      <p data-testid="backend-status">
        {status === "checking" && "Checking backend…"}
        {status === "ok" && "backend OK"}
        {status === "error" && "backend unreachable"}
      </p>
    </main>
  );
}
