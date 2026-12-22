import { createBrowserRouter } from "react-router-dom";

import { App } from "./App";
import { DashboardPage } from "../pages/DashboardPage";
import { FaqPage } from "../pages/FaqPage";
import { ProcedurePage } from "../pages/ProcedurePage";
import { ReportPage } from "../pages/ReportPage";
import { SafetyPage } from "../pages/SafetyPage";
import { SimulatorPage } from "../pages/SimulatorPage";

export const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: "simulator", element: <SimulatorPage /> },
      { path: "procedure", element: <ProcedurePage /> },
      { path: "safety", element: <SafetyPage /> },
      { path: "report", element: <ReportPage /> },
      { path: "faq", element: <FaqPage /> },
    ],
  },
]);
