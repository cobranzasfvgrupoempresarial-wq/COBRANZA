import React, { useState, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { ModuleTab, User } from '../types';
import { getPendingSyncQueue, syncPendingBatchToFirestore } from '../lib/offlineSync';
import {
  LayoutDashboard,
  ReceiptText,
  Building2,
  CalendarDays,
  FileBarChart2,
  FileSpreadsheet,
  Users,
  ShieldAlert,
  UserCheck,
  ChevronDown,
  DollarSign,
  Lock,
  Eye,
  CheckCircle2,
  Save,
  Download,
  Upload,
  Database,
  Cloud,
  CloudUpload,
  CloudDownload,
  RefreshCw,
  X,
  AlertCircle,
} from 'lucide-react';

export const Navbar: React.FC = () => {
  const {
    currentUser,
    users,
    setCurrentUser,
    activeTab,
    setActiveTab,
    isMaster,
    isReadOnly,
    selectedDate,
    getRateForDate,
    setRateForDate,
    lastSavedTime,
    saveSystemData,
    exportSystemBackup,
    importSystemBackup,
    sheetsWebhookUrl,
    setSheetsWebhookUrl,
    syncAllToGoogleSheets,
    isFirebaseSyncing,
    syncStatus,
    syncToFirebaseCloud,
    fetchFromFirebaseCloud,
  } = useApp();

  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [editingRate, setEditingRate] = useState(false);
  const currentRate = getRateForDate(selectedDate);
  const [rateInput, setRateInput] = useState(currentRate.toString());
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [isSyncingSheets, setIsSyncingSheets] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleSaveRate = () => {
    const parsed = parseFloat(rateInput);
    if (!isNaN(parsed) && parsed > 0) {
      setRateForDate(selectedDate, parsed);
    }
    setEditingRate(false);
  };

  const handleManualSave = () => {
    saveSystemData();
    setSaveSuccessMsg('¡Todos los datos han sido guardados exitosamente!');
    setTimeout(() => setSaveSuccessMsg(null), 3000);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        const res = importSystemBackup(content);
        if (res.success) {
          setSaveSuccessMsg(res.message);
          setTimeout(() => setSaveSuccessMsg(null), 4000);
        } else {
          alert(res.message);
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const navItems: { id: ModuleTab; label: string; icon: React.ReactNode; masterOnly?: boolean }[] = [
    {
      id: 'daily_registration',
      label: '1. Bajadas Diarias',
      icon: <ReceiptText className="w-4 h-4" />,
    },
    {
      id: 'finance_daily',
      label: '2. Finanzas & Arqueo',
      icon: <Building2 className="w-4 h-4" />,
    },
    {
      id: 'weekly_matrix',
      label: '3. Consolidado Semanal',
      icon: <CalendarDays className="w-4 h-4" />,
    },
    {
      id: 'monthly_report',
      label: '4. Cierre Mensual',
      icon: <FileBarChart2 className="w-4 h-4" />,
    },
    {
      id: 'smart_import',
      label: '5. Importador (OCR)',
      icon: <FileSpreadsheet className="w-4 h-4" />,
    },
    {
      id: 'dashboard',
      label: '6. Dashboard Gerencial',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      id: 'users',
      label: '7. Gestión Usuarios',
      icon: <Users className="w-4 h-4" />,
      masterOnly: true,
    },
  ];

  return (
    <header className="bg-slate-900 text-white border-b border-slate-800 sticky top-0 z-50">
      {/* Top Banner */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
        {/* Brand & Logo */}
        <div className="flex items-center space-x-3.5">
          <div className="bg-gradient-to-tr from-indigo-600 to-blue-500 p-2.5 rounded-xl shadow-xs border border-indigo-400/30">
            <Building2 className="w-6 h-6 text-white" />
          </div>
          <div>
            <div className="flex items-center space-x-2.5">
              <h1 className="text-lg font-extrabold tracking-tight text-white">
                FV GRUPO EMPRESARIAL
              </h1>
              <span className="text-[11px] bg-indigo-950/80 text-indigo-300 font-semibold px-2 py-0.5 rounded-md border border-indigo-700/60">
                Cobranzas v2.6
              </span>
            </div>
            <p className="text-xs text-slate-400 font-medium">
              Sistema de Control de Cobranzas, Conciliación Financiera y Consolidación Gerencial
            </p>
          </div>
        </div>

        {/* Global Controls & User Profile */}
        <div className="flex items-center space-x-3.5">
          {/* Protection & Sync Status Badge */}
          <div className="hidden md:flex items-center text-xs font-medium">
            {syncStatus === 'synced' && (
              <span className="flex items-center gap-1.5 text-emerald-300 bg-emerald-950/80 px-3 py-1.5 rounded-xl border border-emerald-500/40 text-[11px]">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Respaldo Automático Activo
              </span>
            )}
            {syncStatus === 'pending' && (
              <span className="flex items-center gap-1.5 text-amber-300 bg-amber-950/80 px-3 py-1.5 rounded-xl border border-amber-500/40 text-[11px]">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-spin" />
                Sincronizando datos...
              </span>
            )}
            {syncStatus === 'offline' && (
              <span className="flex items-center gap-1.5 text-slate-300 bg-slate-800/90 px-3 py-1.5 rounded-xl border border-slate-600 text-[11px]">
                <span className="w-2 h-2 rounded-full bg-slate-400" />
                Modo Offline (Guardando Localmente)
              </span>
            )}
          </div>

          {/* Rate Widget */}
          <div className="bg-slate-800/90 border border-slate-700/80 rounded-xl px-3.5 py-1.5 flex items-center space-x-2 text-xs">
            <DollarSign className="w-4 h-4 text-emerald-400" />
            <span className="text-slate-400 font-medium">Tasa ({selectedDate}):</span>
            {editingRate && !isReadOnly ? (
              <div className="flex items-center space-x-1.5">
                <input
                  type="number"
                  step="0.01"
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  className="w-16 bg-slate-950 text-white border border-indigo-500 rounded px-1.5 py-0.5 text-center font-mono focus:outline-none text-xs"
                />
                <button
                  onClick={handleSaveRate}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-2 py-0.5 rounded-md font-semibold text-xs cursor-pointer shadow-xs"
                >
                  OK
                </button>
              </div>
            ) : (
              <button
                onClick={() => {
                  if (!isReadOnly) {
                    setRateInput(currentRate.toString());
                    setEditingRate(true);
                  }
                }}
                disabled={isReadOnly}
                className={`font-mono font-bold text-emerald-300 ${
                  !isReadOnly ? 'hover:underline cursor-pointer' : ''
                }`}
                title={!isReadOnly ? 'Haga clic para modificar tasa' : 'Tasa fija'}
              >
                Bs. {currentRate.toFixed(2)}
              </button>
            )}
          </div>

          {/* Guardar / Respaldar Sistema Button */}
          <button
            onClick={() => setShowSaveModal(true)}
            className="bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500/80 px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center space-x-2 transition-all cursor-pointer shadow-sm active:scale-95"
            title="Guardar información y gestionar copias de seguridad"
          >
            <Save className="w-4 h-4" />
            <span className="hidden sm:inline">Guardar Datos</span>
            <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
          </button>

          {/* User Profile Selector (RBAC Tester) */}
          <div className="relative">
            <button
              onClick={() => setShowUserMenu(!showUserMenu)}
              className="bg-slate-800 hover:bg-slate-700/90 border border-slate-700 text-slate-200 px-3.5 py-1.5 rounded-xl text-xs flex items-center space-x-2.5 transition-colors cursor-pointer shadow-xs"
            >
              <div className="flex items-center space-x-2">
                {currentUser.role === 'Master' ? (
                  <span className="bg-purple-900/90 text-purple-200 border border-purple-600/60 text-[10px] uppercase font-bold px-1.5 py-0.5 rounded">
                    Master
                  </span>
                ) : currentUser.role === 'Administrador' ? (
                  <span className="bg-indigo-900/90 text-indigo-200 border border-indigo-600/60 text-[10px] uppercase font-bold px-1.5 py-0.5 rounded">
                    Analista
                  </span>
                ) : (
                  <span className="bg-amber-900/90 text-amber-200 border border-amber-600/60 text-[10px] uppercase font-bold px-1.5 py-0.5 rounded flex items-center gap-1">
                    <Eye className="w-3 h-3" /> Read-Only
                  </span>
                )}
                <span className="font-semibold text-slate-100">{currentUser.name}</span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>

            {/* Dropdown for role switching */}
            {showUserMenu && (
              <div className="absolute right-0 mt-2 w-72 bg-slate-800 border border-slate-700 rounded-2xl shadow-xl z-50 p-2 text-xs">
                <div className="px-3 py-2 border-b border-slate-700/80 mb-1">
                  <p className="font-bold text-slate-200">Cambiar Usuario Activo</p>
                  <p className="text-[11px] text-slate-400 font-medium">
                    Pruebe los 3 niveles de permisos RBAC
                  </p>
                </div>
                <div className="space-y-1">
                  {users.map((u) => {
                    const isSelected = u.id === currentUser.id;
                    return (
                      <button
                        key={u.id}
                        onClick={() => {
                          setCurrentUser(u);
                          setShowUserMenu(false);
                        }}
                        className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600/20 text-indigo-200 border border-indigo-500/40 font-semibold'
                            : 'hover:bg-slate-700/60 text-slate-300'
                        }`}
                      >
                        <div>
                          <p className="font-medium">{u.name}</p>
                          <p className="text-[10px] text-slate-400">{u.email}</p>
                        </div>
                        <div className="flex items-center space-x-1.5">
                          <span
                            className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                              u.role === 'Master'
                                ? 'bg-purple-900/90 text-purple-200 border border-purple-700/50'
                                : u.role === 'Administrador'
                                ? 'bg-indigo-900/90 text-indigo-200 border border-indigo-700/50'
                                : 'bg-amber-900/90 text-amber-200 border border-amber-700/50'
                            }`}
                          >
                            {u.role}
                          </span>
                          {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-indigo-400" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Save & Backup Modal */}
      {showSaveModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-w-lg w-full p-6 text-slate-100 animate-in fade-in zoom-in duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
              <div className="flex items-center space-x-3">
                <div className="bg-emerald-600/20 p-2.5 rounded-xl border border-emerald-500/30">
                  <Database className="w-6 h-6 text-emerald-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Gestión de Guardado & Respaldos</h3>
                  <p className="text-xs text-slate-400 font-medium">FV Grupo Empresarial — Sistema de Cobranzas</p>
                </div>
              </div>
              <button
                onClick={() => setShowSaveModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Notification Alert */}
            {saveSuccessMsg && (
              <div className="mb-4 bg-emerald-950/90 border border-emerald-700/80 rounded-xl p-3 flex items-center space-x-2.5 text-xs text-emerald-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                <span>{saveSuccessMsg}</span>
              </div>
            )}

            {/* Firebase Cloud Database Synchronization Section */}
            <div className="bg-slate-800/90 border border-indigo-500/30 rounded-xl p-4 mb-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <Cloud className="w-4 h-4 text-indigo-400" />
                  <span className="text-xs font-bold text-white">Base de Datos en la Nube (Firebase)</span>
                </div>
                <span className="text-[10px] bg-indigo-900/80 text-indigo-300 border border-indigo-600/50 px-2 py-0.5 rounded-md font-semibold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
                  Cloud Firestore Activo
                </span>
              </div>

              <p className="text-[11px] text-slate-300 leading-normal">
                Sincronice sus cobros y configuraciones en la nube de Firebase para que todos los analistas y gerentes vean los mismos datos en tiempo real:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={isFirebaseSyncing}
                  onClick={async () => {
                    const res = await syncToFirebaseCloud();
                    // También procesar cola retenida
                    await syncPendingBatchToFirestore();
                    setSaveSuccessMsg(res.message);
                    setTimeout(() => setSaveSuccessMsg(null), 5000);
                  }}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 transition-all"
                >
                  <CloudUpload className={`w-3.5 h-3.5 ${isFirebaseSyncing ? 'animate-bounce' : ''}`} />
                  <span>{isFirebaseSyncing ? 'Subiendo...' : 'Subir Todo a Firebase Cloud'}</span>
                </button>

                <button
                  type="button"
                  disabled={isFirebaseSyncing}
                  onClick={async () => {
                    const res = await fetchFromFirebaseCloud();
                    setSaveSuccessMsg(res.message);
                    setTimeout(() => setSaveSuccessMsg(null), 5000);
                  }}
                  className="bg-slate-700 hover:bg-slate-600 text-cyan-300 text-[11px] font-bold py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50 transition-all border border-slate-600"
                >
                  <CloudDownload className={`w-3.5 h-3.5 ${isFirebaseSyncing ? 'animate-spin' : ''}`} />
                  <span>{isFirebaseSyncing ? 'Descargando...' : 'Descargar Datos de Firebase'}</span>
                </button>
              </div>

              {/* Indicador de cola offline retenida */}
              {getPendingSyncQueue().length > 0 && (
                <div className="bg-amber-950/60 border border-amber-500/40 rounded-lg p-2.5 flex items-center justify-between mt-2">
                  <div className="flex items-center space-x-2">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-[11px] text-amber-200 font-medium">
                      Hay <strong>{getPendingSyncQueue().length}</strong> cambio(s) pendiente(s) por subir a la nube.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await syncPendingBatchToFirestore();
                      setSaveSuccessMsg(res.message);
                      setTimeout(() => setSaveSuccessMsg(null), 5000);
                    }}
                    className="bg-amber-600 hover:bg-amber-500 text-white text-[10px] font-bold px-2.5 py-1 rounded cursor-pointer transition-all"
                  >
                    Sincronizar Ya
                  </button>
                </div>
              )}
            </div>

            {/* Google Sheets Webhook Auto-Save Section */}
            <div className="bg-slate-800/90 border border-emerald-500/30 rounded-xl p-4 mb-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                  <span className="text-xs font-bold text-white">Integración Automática Google Sheets</span>
                </div>
                {sheetsWebhookUrl && sheetsWebhookUrl.startsWith('http') ? (
                  <span className="text-[10px] bg-emerald-900/80 text-emerald-300 border border-emerald-600/50 px-2 py-0.5 rounded-md font-semibold flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Conectado
                  </span>
                ) : (
                  <span className="text-[10px] bg-slate-700 text-slate-300 px-2 py-0.5 rounded-md font-semibold">
                    No Vinculado
                  </span>
                )}
              </div>

              <p className="text-[11px] text-slate-300 leading-normal">
                Pegue la URL del Web App de Google Apps Script para guardar automáticamente cada formulario en su hoja de Google Sheets en tiempo real:
              </p>

              <div>
                <input
                  type="url"
                  placeholder="https://script.google.com/macros/s/.../exec"
                  value={sheetsWebhookUrl}
                  onChange={(e) => setSheetsWebhookUrl(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              {sheetsWebhookUrl && sheetsWebhookUrl.trim().startsWith('http') && (
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isSyncingSheets}
                    onClick={async () => {
                      setIsSyncingSheets(true);
                      const res = await syncAllToGoogleSheets();
                      setIsSyncingSheets(false);
                      setSaveSuccessMsg(res.message);
                      setTimeout(() => setSaveSuccessMsg(null), 4000);
                    }}
                    className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold py-2 px-3 rounded-lg flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>{isSyncingSheets ? 'Sincronizando...' : 'Enviar Todos los Datos a Google Sheets'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Status Card */}
            <div className="bg-slate-800/80 border border-slate-700/80 rounded-xl p-4 mb-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                  Estado de Guardado:
                </span>
                <span className="text-[11px] font-mono text-emerald-400 bg-emerald-950/80 border border-emerald-800/80 px-2 py-0.5 rounded-md">
                  Autoguardado Activo
                </span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed mb-1">
                Toda la información introducida (bajadas diarias, tasas, rutas y usuarios) se guarda <strong>automáticamente en su navegador local</strong> al realizar cualquier cambio.
              </p>
              <p className="text-[11px] text-slate-500 font-mono">
                Última sincronización confirmada: {lastSavedTime}
              </p>
            </div>

            {/* Main Action Buttons */}
            <div className="space-y-3 mb-4">
              <button
                onClick={handleManualSave}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 px-4 rounded-xl text-xs flex items-center justify-center space-x-2.5 shadow-md transition-all cursor-pointer active:scale-98"
              >
                <Save className="w-4 h-4" />
                <span>Guardar y Confirmar Datos Ahora</span>
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <button
                  onClick={exportSystemBackup}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center space-x-2 border border-indigo-500/80 transition-all cursor-pointer shadow-xs"
                >
                  <Download className="w-4 h-4" />
                  <span>Descargar Respaldo JSON</span>
                </button>

                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="bg-slate-800 hover:bg-slate-700/90 text-slate-200 font-semibold py-2.5 px-3 rounded-xl text-xs flex items-center justify-center space-x-2 border border-slate-700 transition-all cursor-pointer shadow-xs"
                >
                  <Upload className="w-4 h-4 text-cyan-400" />
                  <span>Restaurar de Archivo</span>
                </button>
              </div>

              {/* Hidden file input for restore */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>

            {/* Help footer note */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 text-[11px] text-slate-400 flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5" />
              <span>
                <strong>Recomendación:</strong> Descargue un archivo de respaldo semanalmente. De esta forma, si borra el historial de su navegador o cambia de equipo, podrá restaurar la totalidad de sus cobranzas en 1 segundo.
              </span>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
