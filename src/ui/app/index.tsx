import React, { useState, useEffect, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { ConductorProvider } from "./context/ConductorContext";
import { Layout } from "./components/Layout";
import { Dashboard } from "./pages/Dashboard";
import { Sessions } from "./pages/Sessions";
import { SessionDetail } from "./pages/SessionDetail";
import { NewRun } from "./pages/NewRun";
import { Issues } from "./pages/Issues";
import { Analytics } from "./pages/Analytics";
import { PipelineRuns } from "./pages/PipelineRuns";
import { PipelineDetail } from "./pages/PipelineDetail";
import { MemoryBrowser } from "./pages/MemoryBrowser";
import { WorkflowEditor } from "./pages/WorkflowEditor";

function useHashRoute(): string {
  const [hash, setHash] = useState(window.location.hash || "#/");
  useEffect(() => {
    const handler = () => setHash(window.location.hash || "#/");
    window.addEventListener("hashchange", handler);
    return () => window.removeEventListener("hashchange", handler);
  }, []);
  return hash;
}

function App() {
  const hash = useHashRoute();

  const page = useMemo(() => {
    if (hash === "#/" || hash === "#/dashboard") return <Dashboard />;
    if (hash === "#/sessions") return <Sessions />;
    if (hash.startsWith("#/sessions/")) {
      const id = hash.replace("#/sessions/", "");
      return <SessionDetail sessionId={id} />;
    }
    if (hash === "#/new") return <NewRun />;
    if (hash === "#/issues") return <Issues />;
    if (hash === "#/analytics") return <Analytics />;
    if (hash === "#/runs") return <PipelineRuns />;
    if (hash.startsWith("#/runs/")) {
      const id = hash.replace("#/runs/", "");
      return <PipelineDetail runId={id} />;
    }
    if (hash === "#/memory") return <MemoryBrowser />;
    if (hash === "#/workflow") return <WorkflowEditor />;
    return <Dashboard />;
  }, [hash]);

  return (
    <ConductorProvider>
      <Layout currentPath={hash}>{page}</Layout>
    </ConductorProvider>
  );
}

const root = createRoot(document.getElementById("root")!);
root.render(<App />);
