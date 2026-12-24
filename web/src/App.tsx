import { useEffect, useState } from 'react';

interface HealthResponse {
  status: string;
  database: string;
}

export function App() {
  const [health, setHealth] = useState<string>('Checking API...');

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return (await res.json()) as HealthResponse;
      })
      .then((data) => {
        if (active) {
          setHealth(`API: ${data.status}, Database: ${data.database}`);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setHealth(`API check failed: ${err instanceof Error ? err.message : 'unknown error'}`);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="page">
      <h1>SliqDesk</h1>
      <p>Multi-tenant support desk scaffold (Phase 1).</p>
      <p className="status">{health}</p>
    </main>
  );
}
