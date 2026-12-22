import React from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import "bootstrap/dist/css/bootstrap.min.css";
import "./App.css";
import Layout from "./views/Layout";
import NotFound from "./views/NotFound";
import ErrorBoundary from "./components/ErrorBoundary";
import LeaveEditorGuard from "./components/LeaveEditorGuard";
import { LeaveConfirmationProvider } from "./contexts/LeaveConfirmationContext";
import { InstancesProvider } from "./contexts/InstancesContext";
import { UnsavedInstancesProvider } from "./contexts/UnsavedInstancesContext";
import { ToolsProvider } from "./contexts/ToolsContext";
import { ConfigurationModeProvider } from "./contexts/ConfigurationModeContext";
import { MaintenanceStatusProvider } from "./contexts/MaintenanceStatusContext";

import { QueryHome } from "./modules/query-builder/QueryHome";
import { QueryDetail } from "./modules/query-builder/QueryDetail";
import SuiteHome from "./modules/home/SuiteHome";
import DocumentationHome from "./modules/documentation/DocumentationHome";
import EditorHome from "./modules/editor/EditorHome";
import InstanceDetail from "./modules/editor/InstanceDetail";
import InvitationRedemption from "./modules/editor/InvitationRedemption";
import VisualizerHome from "./modules/visualizer/VisualizerHome";
import ModelerHome from "./modules/modeler/ModelerHome";
import StatisticsHome from "./modules/statistics/StatisticsHome";
import ApiHome from "./modules/api/ApiHome";
import AdminHome from "./modules/admin/AdminHome";
import SpacesHome from "./modules/spaces/SpacesHome";
import ToolsHome from "./modules/tools/ToolsHome";

function App() {
  return (
    <LeaveConfirmationProvider>
    <InstancesProvider>
      <UnsavedInstancesProvider>
        <ToolsProvider>
        <ConfigurationModeProvider>
        <MaintenanceStatusProvider>
        <LeaveEditorGuard />
        <Layout>
        <ErrorBoundary>
        <Routes>
          <Route index element={<SuiteHome />} />
          <Route path="queries" element={<QueryHome />} />
          <Route path="queries/shared" element={<Navigate to="/queries" replace />} />
          <Route path="queries/:queryId" element={<QueryDetail />} />
          <Route path="editor" element={<EditorHome />} />
          <Route path="editor/instances/:instanceId" element={<InstanceDetail />} />
          <Route path="invitations/:token" element={<InvitationRedemption />} />
          <Route path="visualizer/*" element={<VisualizerHome />} />
          <Route path="modeler/*" element={<ModelerHome />} />
          <Route path="statistics" element={<StatisticsHome />} />
          <Route path="core-api" element={<ApiHome />} />
          <Route path="spaces/*" element={<SpacesHome />} />
          <Route path="admin/*" element={<AdminHome />} />
          <Route path="documentation" element={<DocumentationHome />} />
          <Route path="tools/:categoryId" element={<ToolsHome />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </ErrorBoundary>
      </Layout>
        </MaintenanceStatusProvider>
        </ConfigurationModeProvider>
        </ToolsProvider>
      </UnsavedInstancesProvider>
    </InstancesProvider>
    </LeaveConfirmationProvider>
  );
}

export default App;
