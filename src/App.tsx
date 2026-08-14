import React, { useEffect } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Navbar } from './components/Navbar';
import { DailyRegistrationModule } from './components/DailyRegistrationModule';
import { FinanceDailyReportModule } from './components/FinanceDailyReportModule';
import { WeeklyConsolidatedModule } from './components/WeeklyConsolidatedModule';
import { MonthlyReportModule } from './components/MonthlyReportModule';
import { WeeklyProjectionModule } from './components/WeeklyProjectionModule';
import { ManagerDashboardModule } from './components/ManagerDashboardModule';
import { UserManagementModule } from './components/UserManagementModule';
import { initAutoBackupCron } from './lib/autoBackupCron';
import { initOfflineSyncListener } from './lib/offlineSync';
import { syncLocalDataToCloudNow } from './lib/firebase';

import {
  ReceiptText,
  Building2,
  CalendarDays,
  FileBarChart2,
  Target,
  TrendingUp,
  Users,
  ShieldCheck,
  Radio,
  CloudUpload,
} from 'lucide-react';

const MainContent: React.FC = () => {
  const {
    isMaster,
    activeTab,
    setActiveTab,
    setSyncStatus,
    records,
    syncToFirebaseCloud,
    fetchFromFirebaseCloud,
    isFirebaseSyncing,
  } = useApp();

  useEffect(() => {
    // Inicializar el cron de respaldo diario automático (verifica cada 15 minutos y dispara a partir de las 5:00 PM)
    const cleanupCron = initAutoBackupCron();
    // Inicializar listener de auto-sincronización cuando se restablece la conexión
    const cleanupOfflineSync = initOfflineSyncListener(
      undefined,
      (status) => setSyncStatus(status)
    );

    return () => {
      cleanupCron();
      cleanupOfflineSync();
    };
  }, [setSyncStatus]);

  const distinctDates = Array.from(new Set(records.map((r) => r.fecha).filter(Boolean))).sort();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans flex flex-col selection:bg-indigo-600 selection:text-white antialiased">
      <Navbar />

      {/* Barra de Sincronización Multi-Dispositivo (PC, Teléfonos, Tablets) */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white border-b border-indigo-500/20 px-4 py-2 text-xs shadow-xs">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-2.5 w-2.5 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
            </span>
            <span className="font-semibold text-blue-100 flex items-center gap-1.5 text-xs">
              <Radio className="w-3.5 h-3.5 text-cyan-400" />
              Sincronización Multi-Dispositivo Activa
            </span>
            <span className="bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 px-2 py-0.5 rounded-full text-[11px] font-mono font-bold">
              {records.length} registros ({distinctDates.length} días)
            </span>
            <span className="hidden lg:inline text-indigo-200/70 text-[11px]">
              • Tiempo real activo en PC, teléfonos y tablets
            </span>
          </div>

          <div className="flex items-center space-x-2 ml-auto">
            <button
              onClick={async () => {
                const res = await fetchFromFirebaseCloud();
                if (res.success) {
                  alert(res.message);
                } else {
                  alert(`⚠️ ${res.message}`);
                }
              }}
              disabled={isFirebaseSyncing}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-2.5 py-1.5 rounded-lg text-xs flex items-center space-x-1 shadow-xs transition-all cursor-pointer border border-slate-600 active:scale-95 disabled:opacity-50"
              title="Descargar y refrescar registros directamente desde la nube Firestore"
            >
              <span>📥 Descargar de Nube</span>
            </button>

            <button
              onClick={async () => {
                await syncLocalDataToCloudNow(records);
              }}
              disabled={isFirebaseSyncing}
              className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold px-3 py-1.5 rounded-lg text-xs flex items-center space-x-1.5 shadow-xs transition-all cursor-pointer border border-indigo-400/30 active:scale-95 disabled:opacity-50"
              title="Forzar subida de todos los días y registros a la nube Firestore"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>⬆️ Forzar Subida Completa a la Nube</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Secondary Module Bar (Sticky under Navbar) */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex overflow-x-auto space-x-1.5 py-2 scrollbar-none">
            <button
              onClick={() => setActiveTab('daily_registration')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center space-x-2 transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'daily_registration'
                  ? 'bg-indigo-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <ReceiptText className={`w-4 h-4 ${activeTab === 'daily_registration' ? 'text-white' : 'text-indigo-600'}`} />
              <span>1. Bajadas Diarias</span>
            </button>

            <button
              onClick={() => setActiveTab('finance_daily')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center space-x-2 transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'finance_daily'
                  ? 'bg-indigo-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Building2 className={`w-4 h-4 ${activeTab === 'finance_daily' ? 'text-white' : 'text-emerald-600'}`} />
              <span>2. Mini-Reporte Finanzas</span>
            </button>

            <button
              onClick={() => setActiveTab('weekly_matrix')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center space-x-2 transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'weekly_matrix'
                  ? 'bg-indigo-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <CalendarDays className={`w-4 h-4 ${activeTab === 'weekly_matrix' ? 'text-white' : 'text-amber-600'}`} />
              <span>3. Consolidado Semanal</span>
            </button>

            <button
              onClick={() => setActiveTab('monthly_report')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center space-x-2 transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'monthly_report'
                  ? 'bg-indigo-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <FileBarChart2 className={`w-4 h-4 ${activeTab === 'monthly_report' ? 'text-white' : 'text-purple-600'}`} />
              <span>4. Reporte Mensual</span>
            </button>

            <button
              onClick={() => setActiveTab('weekly_projection')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center space-x-2 transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'weekly_projection' || activeTab === 'smart_import'
                  ? 'bg-indigo-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Target className={`w-4 h-4 ${activeTab === 'weekly_projection' || activeTab === 'smart_import' ? 'text-white' : 'text-cyan-600'}`} />
              <span>5. Proyección Semanal</span>
            </button>

            <button
              onClick={() => setActiveTab('dashboard')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center space-x-2 transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'dashboard'
                  ? 'bg-indigo-600 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <TrendingUp className={`w-4 h-4 ${activeTab === 'dashboard' ? 'text-white' : 'text-blue-600'}`} />
              <span>6. Dashboard Gerencial</span>
            </button>

            <button
              onClick={() => setActiveTab('users')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center space-x-2 transition-all whitespace-nowrap cursor-pointer ${
                activeTab === 'users'
                  ? 'bg-purple-700 text-white shadow-xs font-bold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-purple-50'
              }`}
            >
              <Users className={`w-4 h-4 ${activeTab === 'users' ? 'text-white' : 'text-purple-600'}`} />
              <span>7. Gestión de Usuarios (RBAC)</span>
              {isMaster && (
                <span className="bg-purple-100 text-purple-800 text-[10px] px-1.5 py-0.5 rounded font-mono font-bold border border-purple-200">
                  Master
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Module Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'daily_registration' && <DailyRegistrationModule />}
        {activeTab === 'finance_daily' && <FinanceDailyReportModule />}
        {activeTab === 'weekly_matrix' && <WeeklyConsolidatedModule />}
        {activeTab === 'monthly_report' && <MonthlyReportModule />}
        {(activeTab === 'weekly_projection' || activeTab === 'smart_import') && <WeeklyProjectionModule />}
        {activeTab === 'dashboard' && <ManagerDashboardModule />}
        {activeTab === 'users' && <UserManagementModule />}
      </main>

      {/* System Footer */}
      <footer className="bg-white border-t border-slate-200 py-4 text-center text-xs text-slate-500 font-medium">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>FV Grupo Empresarial C.A. — Systema Integrado de Control de Cobranzas v2.6</span>
          <span className="flex items-center gap-1.5 text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> Conciliación Bancaria y Consolidación Semanal Directa
          </span>
        </div>
      </footer>
    </div>
  );
};

export function App() {
  return (
    <AppProvider>
      <MainContent />
    </AppProvider>
  );
}

export default App;
