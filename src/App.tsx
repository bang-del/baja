import React from 'react';
import { LabProvider, useLab } from './context/LabContext';
import { Layout } from './components/Layout';
import { ErrorBoundary, ToastContainer } from './components/UiPrimitives';
import { DashboardPage } from './pages/DashboardPage';
import { FormulaLabPage } from './pages/FormulaLabPage';
import { NutrientAnalysisPage } from './pages/NutrientAnalysisPage';
import { FormulaScalingPage } from './pages/FormulaScalingPage';
import { StockCalculatorPage } from './pages/StockCalculatorPage';
import { InventoryPage } from './pages/InventoryPage';
import { ProductionPage } from './pages/ProductionPage';
import { FinancePage } from './pages/FinancePage';
import { CostAnalysisPage } from './pages/CostAnalysisPage';
import { HistoryReportsPage } from './pages/HistoryReportsPage';
import { SettingsPage } from './pages/SettingsPage';

const AppWorkspace: React.FC = () => {
  const { activeRoute, toasts, dismissToast } = useLab();

  const renderPage = () => {
    switch (activeRoute) {
      case 'dashboard':
        return <DashboardPage />;
      case 'formula-lab':
        return <FormulaLabPage />;
      case 'nutrient-analysis':
        return <NutrientAnalysisPage />;
      case 'formula-scaling':
        return <FormulaScalingPage />;
      case 'stock-calculator':
        return <StockCalculatorPage />;
      case 'inventory':
        return <InventoryPage />;
      case 'production':
        return <ProductionPage />;
      case 'finance':
        return <FinancePage />;
      case 'cost-analysis':
        return <CostAnalysisPage />;
      case 'history-reports':
        return <HistoryReportsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <>
      <Layout>{renderPage()}</Layout>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <LabProvider>
        <AppWorkspace />
      </LabProvider>
    </ErrorBoundary>
  );
}
