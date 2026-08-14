import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  User,
  DailyRecord,
  DailyExchangeRate,
  RouteStatus,
  WeeklyProjection,
  ModuleTab,
  Vendedor,
  Zona,
} from '../types';
import {
  INITIAL_USERS,
  INITIAL_DAILY_RECORDS,
  INITIAL_RATES,
  VENDEDORES as DEFAULT_VENDEDORES,
  ZONAS as DEFAULT_ZONAS,
  VENDEDOR_ZONAS_MAP as DEFAULT_VENDEDOR_ZONAS_MAP,
  LOCAL_STORAGE_USERS,
  LOCAL_STORAGE_RECORDS,
  LOCAL_STORAGE_RATES,
  LOCAL_STORAGE_ROUTES,
  LOCAL_STORAGE_PROJECTIONS,
  LOCAL_STORAGE_VENDEDORES,
  LOCAL_STORAGE_ZONAS,
  LOCAL_STORAGE_VENDEDOR_ZONAS_MAP,
  LOCAL_STORAGE_SHEETS_WEBHOOK,
  LOCAL_STORAGE_PORTFOLIO,
} from '../lib/constants';
import { getWeekCycleForDate } from '../lib/utils';
import { db, migrateLocalDataToFirestore, saveRecordRealtime, saveBatchRecordsRealtime, deleteRecordRealtime, uploadExistingDataToCloud } from '../lib/firebase';
import { collection, getDocs, doc, getDoc, setDoc, deleteDoc, onSnapshot, query } from 'firebase/firestore';
import { useAutoSave } from '../hooks/useAutoSave';
import { enqueuePendingSync } from '../lib/offlineSync';

interface AppContextType {
  // Auth & RBAC
  currentUser: User;
  users: User[];
  setCurrentUser: (user: User) => void;
  addUser: (user: Omit<User, 'id'>) => void;
  updateUser: (user: User) => void;
  toggleUserActive: (userId: string) => void;

  // Master Data (Vendedores & Zonas)
  vendedores: Vendedor[];
  zonas: Zona[];
  vendedorZonasMap: Record<Vendedor, Zona[]>;
  addVendedor: (nombre: string) => void;
  addZona: (nombre: string) => void;
  assignZonaToVendedor: (vendedor: Vendedor, zona: Zona) => void;
  removeZonaFromVendedor: (vendedor: Vendedor, zona: Zona) => void;
  
  // RBAC Permission Helpers
  isMaster: boolean;
  isAnalyst: boolean;
  isProjection: boolean;
  isReadOnly: boolean;

  // Active Tab
  activeTab: ModuleTab;
  setActiveTab: (tab: ModuleTab) => void;

  // Daily Records (Source of Truth)
  records: DailyRecord[];
  addRecord: (record: Omit<DailyRecord, 'id' | 'createdAt'>) => void;
  addMultipleRecords: (newRecords: Omit<DailyRecord, 'id' | 'createdAt'>[]) => { added: number; skipped: number };
  updateRecord: (record: DailyRecord) => void;
  deleteRecord: (id: string) => void;
  deleteMultipleRecords: (ids: string[]) => void;
  clearAllRecords: () => void;

  // Exchange Rates
  exchangeRates: Record<string, number>; // date -> rate
  getRateForDate: (dateStr: string) => number;
  setRateForDate: (dateStr: string, rate: number) => void;

  // Weekly Route Visited Statuses
  routeStatuses: Record<string, boolean>; // `${weekKey}_${vendedor}_${zona}` -> visited
  setRouteVisitedStatus: (weekKey: string, vendedor: Vendedor, zona: Zona, visited: boolean) => void;
  isRouteVisited: (weekKey: string, vendedor: Vendedor, zona: Zona) => boolean;

  // Weekly Projections
  weeklyProjections: Record<string, number>; // `${weekKey}_${sellerOrZoneKey}` -> projectionUSD
  setWeeklyProjection: (weekKey: string, key: string, amountUSD: number) => void;
  getWeeklyProjection: (weekKey: string, key: string) => number;

  // Active Date Filter for Daily & Finance Reports
  selectedDate: string; // YYYY-MM-DD
  setSelectedDate: (dateStr: string) => void;

  // Active Week Selection for Consolidado Semanal
  selectedWeekKey: string;
  setSelectedWeekKey: (weekKey: string) => void;

  // Manual Persistence & Backup Tools
  lastSavedTime: string;
  saveSystemData: () => void;
  exportSystemBackup: () => void;
  importSystemBackup: (jsonContent: string) => { success: boolean; message: string };

  // Google Sheets Integration
  sheetsWebhookUrl: string;
  setSheetsWebhookUrl: (url: string) => void;
  syncAllToGoogleSheets: () => Promise<{ success: boolean; message: string }>;

  // Firebase Cloud Sync & Protection Status
  isFirebaseSyncing: boolean;
  syncStatus: 'synced' | 'pending' | 'offline';
  setSyncStatus: (status: 'synced' | 'pending' | 'offline') => void;
  syncToFirebaseCloud: () => Promise<{ success: boolean; message: string }>;
  fetchFromFirebaseCloud: () => Promise<{ success: boolean; message: string }>;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Google Sheets Webhook Configuration
  const [sheetsWebhookUrl, setSheetsWebhookUrlState] = useState<string>(() => {
    return localStorage.getItem(LOCAL_STORAGE_SHEETS_WEBHOOK) || '';
  });

  const setSheetsWebhookUrl = (url: string) => {
    setSheetsWebhookUrlState(url);
    try {
      localStorage.setItem(LOCAL_STORAGE_SHEETS_WEBHOOK, url);
    } catch (e) {
      console.error('Error saving sheets webhook url', e);
    }
  };

  const postToSheetsWebhook = (payload: any) => {
    if (!sheetsWebhookUrl || !sheetsWebhookUrl.trim().startsWith('http')) return;
    try {
      fetch(sheetsWebhookUrl.trim(), {
        method: 'POST',
        mode: 'no-cors',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }).catch((err) => {
        console.warn('Google Sheets Webhook POST warning:', err);
      });
    } catch (err) {
      console.warn('Google Sheets Webhook POST exception:', err);
    }
  };

  const syncAllToGoogleSheets = async (): Promise<{ success: boolean; message: string }> => {
    if (!sheetsWebhookUrl || !sheetsWebhookUrl.trim().startsWith('http')) {
      return { success: false, message: 'Por favor ingrese una URL válida de Google Apps Script Web App.' };
    }
    try {
      await fetch(sheetsWebhookUrl.trim(), {
        method: 'POST',
        mode: 'no-cors',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ records, action: 'sync_all' }),
      });
      return { success: true, message: `Se enviaron ${records.length} registros a Google Sheets correctamente.` };
    } catch (err: any) {
      return { success: false, message: `Error al conectar con Google Sheets: ${err.message || 'Error de red'}` };
    }
  };

  // Firebase Cloud State & Protection Status
  const [isFirebaseSyncing, setIsFirebaseSyncing] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<'synced' | 'pending' | 'offline'>(() => {
    return typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced';
  });

  const syncToFirebaseCloud = async (): Promise<{ success: boolean; message: string }> => {
    setIsFirebaseSyncing(true);
    try {
      const res = await uploadExistingDataToCloud(records);

      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLastSavedTime(nowStr);
      return res;
    } catch (err: any) {
      return { success: false, message: err?.message || 'Error al sincronizar con Firebase' };
    } finally {
      setIsFirebaseSyncing(false);
    }
  };

  const fetchFromFirebaseCloud = async (): Promise<{ success: boolean; message: string }> => {
    setIsFirebaseSyncing(true);
    try {
      // 1. Obtener registros de daily_records
      const querySnapshot = await getDocs(collection(db, 'daily_records'));
      const cloudRecords: DailyRecord[] = [];
      querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (!data.isDeleted) {
          cloudRecords.push({ ...(data as DailyRecord), id: docSnap.id });
        }
      });

      // 2. Obtener configuraciones del sistema
      const configDoc = await getDoc(doc(db, 'system_config', 'main_config'));
      if (configDoc.exists()) {
        const configData = configDoc.data();
        if (configData.exchangeRates) setExchangeRates(configData.exchangeRates);
        if (configData.weeklyProjections) setWeeklyProjections(configData.weeklyProjections);
        if (configData.routeStatuses) setRouteStatuses(configData.routeStatuses);
        if (configData.portfolioMap) {
          try {
            localStorage.setItem('cobranzas_fv_portfolio_details_v1', JSON.stringify(configData.portfolioMap));
          } catch (e) {
            console.error('Error saving portfolioMap', e);
          }
        }
      }

      if (cloudRecords.length > 0) {
        cloudRecords.sort((a, b) => {
          if (a.fecha !== b.fecha) return (b.fecha || '').localeCompare(a.fecha || '');
          return (b.createdAt || '').localeCompare(a.createdAt || '');
        });
        setRecords(cloudRecords);
        localStorage.setItem('fv_daily_records', JSON.stringify(cloudRecords));
        localStorage.setItem(LOCAL_STORAGE_RECORDS, JSON.stringify(cloudRecords));
      }

      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLastSavedTime(nowStr);

      return {
        success: true,
        message: `¡Carga exitosa! Se descargaron ${cloudRecords.length} registros y la configuración desde Firebase Cloud.`,
      };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Error al obtener datos de Firebase' };
    } finally {
      setIsFirebaseSyncing(false);
    }
  };
  // Master Data State
  const [vendedores, setVendedores] = useState<Vendedor[]>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_VENDEDORES);
    return saved ? JSON.parse(saved) : DEFAULT_VENDEDORES;
  });

  const [zonas, setZonas] = useState<Zona[]>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_ZONAS);
    return saved ? JSON.parse(saved) : DEFAULT_ZONAS;
  });

  const [vendedorZonasMap, setVendedorZonasMap] = useState<Record<Vendedor, Zona[]>>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_VENDEDOR_ZONAS_MAP);
    return saved ? JSON.parse(saved) : DEFAULT_VENDEDOR_ZONAS_MAP;
  });

  // Initial Users State
  const [users, setUsers] = useState<User[]>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_USERS);
    return saved ? JSON.parse(saved) : INITIAL_USERS;
  });

  // Current Active User (Default to Master or Carlos Rivas)
  const [currentUser, setCurrentUser] = useState<User>(() => {
    return users.find((u) => u.username === 'master') || users[0];
  });

  // Active Tab
  const [activeTab, setActiveTab] = useState<ModuleTab>('dashboard');

  // Daily Records (Source of Truth)
  const [records, setRecords] = useState<DailyRecord[]>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_RECORDS);
    return saved ? JSON.parse(saved) : INITIAL_DAILY_RECORDS;
  });

  // Exchange Rates
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_RATES);
    if (saved) return JSON.parse(saved);
    const initialMap: Record<string, number> = {};
    INITIAL_RATES.forEach((r) => {
      initialMap[r.date] = r.rate;
    });
    return initialMap;
  });

  // Route Statuses (Visited vs Not Visited)
  const [routeStatuses, setRouteStatuses] = useState<Record<string, boolean>>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_ROUTES);
    if (saved) return JSON.parse(saved);
    // Seed some visited routes by default
    const currentWeekKey = getWeekCycleForDate('2026-08-01').weekKey;
    return {
      [`${currentWeekKey}_Kevin_Boconó`]: true,
      [`${currentWeekKey}_Gregory_Acarigua`]: true,
      [`${currentWeekKey}_Gregory_Turén`]: true,
      [`${currentWeekKey}_Luis Vallez_Guanare`]: true,
      [`${currentWeekKey}_Yoel_Barinas`]: true,
      [`${currentWeekKey}_FV_FV`]: true,
      [`${currentWeekKey}_Kevin_La Puerta`]: false,
      [`${currentWeekKey}_Gustavo_Valera`]: false,
    };
  });

  // Weekly Projections ($)
  const [weeklyProjections, setWeeklyProjections] = useState<Record<string, number>>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_PROJECTIONS);
    if (saved) return JSON.parse(saved);
    const currentWeekKey = getWeekCycleForDate('2026-08-01').weekKey;
    return {
      [`${currentWeekKey}_Kevin_Boconó`]: 2000,
      [`${currentWeekKey}_Kevin_La Puerta`]: 2500,
      [`${currentWeekKey}_Gregory_Acarigua`]: 3000,
      [`${currentWeekKey}_Gregory_Turén`]: 3500,
      [`${currentWeekKey}_Luis Vallez_Guanare`]: 2500,
      [`${currentWeekKey}_Yoel_Barinas`]: 2000,
      [`${currentWeekKey}_FV_FV`]: 7000,
      [`${currentWeekKey}_Gustavo_Valera`]: 1800,
    };
  });

  // Date Selections
  const [selectedDate, setSelectedDate] = useState<string>('2026-08-06');
  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(() => {
    return getWeekCycleForDate('2026-08-06').weekKey;
  });

  // Master Data Methods
  const addVendedor = (nombre: string) => {
    const trimmed = nombre.trim();
    if (!trimmed || vendedores.includes(trimmed)) return;
    setVendedores((prev) => [...prev, trimmed]);
    setVendedorZonasMap((prev) => ({ ...prev, [trimmed]: [] }));
  };

  const addZona = (nombre: string) => {
    const trimmed = nombre.trim();
    if (!trimmed || zonas.includes(trimmed)) return;
    setZonas((prev) => [...prev, trimmed]);
  };

  const assignZonaToVendedor = (vendedor: Vendedor, zona: Zona) => {
    setVendedorZonasMap((prev) => {
      const current = prev[vendedor] || [];
      if (current.includes(zona)) return prev;
      return { ...prev, [vendedor]: [...current, zona] };
    });
  };

  const removeZonaFromVendedor = (vendedor: Vendedor, zona: Zona) => {
    setVendedorZonasMap((prev) => {
      const current = prev[vendedor] || [];
      return { ...prev, [vendedor]: current.filter((z) => z !== zona) };
    });
  };

  // AutoSave Hooks with timestamp recording & debounce
  useAutoSave(records, LOCAL_STORAGE_RECORDS);
  useAutoSave(records, 'fv_daily_records');
  useAutoSave(exchangeRates, LOCAL_STORAGE_RATES);
  useAutoSave(exchangeRates, 'fv_exchange_rates');
  useAutoSave(routeStatuses, LOCAL_STORAGE_ROUTES);
  useAutoSave(weeklyProjections, LOCAL_STORAGE_PROJECTIONS);
  useAutoSave(weeklyProjections, 'fv_weekly_projections');
  useAutoSave(users, LOCAL_STORAGE_USERS);
  useAutoSave(vendedores, LOCAL_STORAGE_VENDEDORES);
  useAutoSave(zonas, LOCAL_STORAGE_ZONAS);
  useAutoSave(vendedorZonasMap, LOCAL_STORAGE_VENDEDOR_ZONAS_MAP);

  // 🔄 CONEXIÓN EN TIEMPO REAL MULTI-DISPOSITIVO (Cloud Firestore onSnapshot)
  useEffect(() => {
    if (!db) return;

    // 1. Escuchar en tiempo real la colección de cobranzas
    let unsubscribeRecords: (() => void) | undefined;
    try {
      const qRecords = query(collection(db, 'daily_records'));
      unsubscribeRecords = onSnapshot(
        qRecords,
        (snapshot) => {
          if (!snapshot.empty) {
            const liveRecords: DailyRecord[] = [];
            snapshot.forEach((docSnap) => {
              const data = docSnap.data();
              if (!data.isDeleted) {
                liveRecords.push({ id: docSnap.id, ...data } as DailyRecord);
              }
            });
            if (liveRecords.length > 0) {
              // Ordenar por fecha descendente y luego por hora de creación
              liveRecords.sort((a, b) => {
                if (a.fecha !== b.fecha) return (b.fecha || '').localeCompare(a.fecha || '');
                return (b.createdAt || '').localeCompare(a.createdAt || '');
              });
              setRecords(liveRecords);
              localStorage.setItem('fv_daily_records', JSON.stringify(liveRecords));
              localStorage.setItem(LOCAL_STORAGE_RECORDS, JSON.stringify(liveRecords));
            }
            setSyncStatus('synced');
          }
        },
        (error) => {
          console.warn('Firestore realtime listener offline or unavailable:', error);
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setSyncStatus('offline');
          }
        }
      );
    } catch (e) {
      console.warn('Error setting up records realtime listener:', e);
    }

    // 2. Escuchar en tiempo real la configuración del sistema (Tasas, Proyecciones)
    let unsubscribeConfig: (() => void) | undefined;
    try {
      const configRef = doc(db, 'system_config', 'main_config');
      unsubscribeConfig = onSnapshot(
        configRef,
        (docSnap) => {
          if (docSnap.exists()) {
            const configData = docSnap.data();
            if (configData.exchangeRates) setExchangeRates((prev) => ({ ...prev, ...configData.exchangeRates }));
            if (configData.weeklyProjections) setWeeklyProjections((prev) => ({ ...prev, ...configData.weeklyProjections }));
            if (configData.routeStatuses) setRouteStatuses((prev) => ({ ...prev, ...configData.routeStatuses }));
          }
        },
        (error) => {
          console.warn('Firestore config listener error:', error);
        }
      );
    } catch (e) {
      console.warn('Error setting up config realtime listener:', e);
    }

    return () => {
      if (unsubscribeRecords) unsubscribeRecords();
      if (unsubscribeConfig) unsubscribeConfig();
    };
  }, []);

  // Permissions
  const isMaster = currentUser.role === 'Master';
  const isAnalyst = currentUser.role === 'Administrador';
  const isProjection = currentUser.role === 'Proyección';
  const isReadOnly = isProjection; // Gerencia Read Only

  // Rate Helper
  const getRateForDate = (dateStr: string): number => {
    return exchangeRates[dateStr] || 68.50; // default fallback rate
  };

  const setRateForDate = (dateStr: string, rate: number) => {
    if (isReadOnly) return;
    setExchangeRates((prev) => ({ ...prev, [dateStr]: rate }));
  };

  // User Actions
  const addUser = (userData: Omit<User, 'id'>) => {
    if (!isMaster) return; // Master Only
    const newId = `usr-${Date.now()}`;
    const newUser: User = { ...userData, id: newId };
    setUsers((prev) => [...prev, newUser]);
  };

  const updateUser = (updatedUser: User) => {
    if (!isMaster) return;
    setUsers((prev) => prev.map((u) => (u.id === updatedUser.id ? updatedUser : u)));
    if (currentUser.id === updatedUser.id) {
      setCurrentUser(updatedUser);
    }
  };

  const toggleUserActive = (userId: string) => {
    if (!isMaster) return;
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, active: !u.active } : u))
    );
  };

  // Record Actions (Source of Truth)
  const addRecord = (newRec: Omit<DailyRecord, 'id' | 'createdAt'>) => {
    if (isReadOnly) return;
    const id = `rec-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const fullRecord: DailyRecord = {
      ...newRec,
      id,
      // Immutable auto-imputation of Analista name for Analistas role
      analista: isAnalyst ? currentUser.name : newRec.analista || currentUser.name,
      createdAt: new Date().toISOString(),
    };
    setRecords((prev) => [fullRecord, ...prev]);
    saveRecordRealtime(fullRecord);
    enqueuePendingSync({
      id: fullRecord.id,
      type: 'DAILY_RECORD',
      action: 'CREATE',
      payload: fullRecord,
    });
    postToSheetsWebhook(fullRecord);
  };

  const addMultipleRecords = (newRecords: Omit<DailyRecord, 'id' | 'createdAt'>[]) => {
    if (isReadOnly) {
      console.warn('⚠️ [Import] El usuario actual está en modo sólo lectura.');
      return { added: 0, skipped: 0, skippedRecords: [] };
    }
    let addedCount = 0;
    let skippedCount = 0;

    console.log(`[Import] Procesando ${newRecords.length} registros para importación...`);

    const existingKeys = new Set(
      records.map(
        (r) =>
          `${r.fecha}_${(r.ref || '').trim().toLowerCase()}_${(r.banco || '').trim().toLowerCase()}_${Number(r.montoBs || 0).toFixed(2)}_${Number(r.montoUSD || 0).toFixed(2)}`
      )
    );
    const recordsToAdd: DailyRecord[] = [];
    const skippedRecordsList: {
      ref: string;
      banco: string;
      cliente: string;
      montoBs: number;
      montoUSD: number;
      fecha: string;
    }[] = [];

    const nowIso = new Date().toISOString();
    const timestampNow = Date.now();

    newRecords.forEach((rec, idx) => {
      const cleanRef = String(rec.ref || '').trim();
      const cleanCliente = String(rec.cliente || '').trim();
      const cleanBanco = String(rec.banco || '').trim();
      const numBs = Number(rec.montoBs || 0);
      const numUSD = Number(rec.montoUSD || 0);
      const cleanFecha = String(rec.fecha || '').trim();

      // Auto-generated references shouldn't trigger collision unless identical client & amount
      const isAutoRef = cleanRef.startsWith('REF-IMP-') || cleanRef.startsWith('REF-EXCEL-');
      const key = isAutoRef
        ? `${cleanFecha}_${cleanCliente.toLowerCase()}_${cleanBanco.toLowerCase()}_${numBs.toFixed(2)}_${numUSD.toFixed(2)}`
        : `${cleanFecha}_${cleanRef.toLowerCase()}_${cleanBanco.toLowerCase()}_${numBs.toFixed(2)}_${numUSD.toFixed(2)}`;

      if (existingKeys.has(key)) {
        skippedCount++;
        skippedRecordsList.push({
          ref: cleanRef,
          banco: cleanBanco,
          cliente: cleanCliente,
          montoBs: numBs,
          montoUSD: numUSD,
          fecha: cleanFecha,
        });
      } else {
        existingKeys.add(key);
        addedCount++;
        
        // Deterministic unique ID: REC-YYYY-MM-DD-REF-TIMESTAMP-RANDOM
        const safeRefPart = cleanRef.replace(/[^a-zA-Z0-9]/g, '').substring(0, 15) || `IDX${idx}`;
        const recordId = `REC-${cleanFecha}-${safeRefPart}-${timestampNow}-${idx}`;

        const recItem: DailyRecord = {
          ...rec,
          id: recordId,
          ref: cleanRef || `REF-IMP-${idx + 1}`,
          cliente: cleanCliente || 'Cliente General',
          banco: rec.banco || 'Venezuela 0098',
          montoBs: numBs,
          montoUSD: numUSD,
          tasa: Number(rec.tasa || 0),
          analista: isAnalyst ? currentUser.name : rec.analista || currentUser.name,
          createdAt: nowIso,
        };

        recordsToAdd.push(recItem);
        enqueuePendingSync({
          id: recItem.id,
          type: 'DAILY_RECORD',
          action: 'CREATE',
          payload: recItem,
        });
      }
    });

    if (recordsToAdd.length > 0) {
      console.log(`[Import] Insertando ${recordsToAdd.length} registros en el estado local...`);
      setRecords((prev) => {
        const nextRecords = [...recordsToAdd, ...prev];
        // Persistencia Híbrida de Respaldo Local Inmediata (localStorage)
        try {
          localStorage.setItem('fv_daily_records', JSON.stringify(nextRecords));
          localStorage.setItem(LOCAL_STORAGE_RECORDS, JSON.stringify(nextRecords));
        } catch (e) {
          console.warn('Error al persistir respaldo en localStorage:', e);
        }
        return nextRecords;
      });

      // Escritura Directa en Cloud Firestore en lotes atómicos (Batch Write)
      saveBatchRecordsRealtime(recordsToAdd).then((res) => {
        if (res.success) {
          console.log(`✅ [Firestore Sincronizado] ${res.count} registros guardados en Firestore.`);
        } else {
          console.warn(`⚠️ [Firestore Aviso] Error al escribir lote en Firestore:`, res.error);
        }
      });

      postToSheetsWebhook(recordsToAdd);
    }

    console.log(`✅ [Import Finalizado] Agregados: ${addedCount}, Omitidos: ${skippedCount}`);
    return { added: addedCount, skipped: skippedCount, skippedRecords: skippedRecordsList };
  };

  const updateRecord = (updatedRec: DailyRecord) => {
    if (isReadOnly) return;
    const finalRecord = {
      ...updatedRec,
      analista: isAnalyst ? currentUser.name : updatedRec.analista,
    };
    setRecords((prev) =>
      prev.map((r) => (r.id === updatedRec.id ? finalRecord : r))
    );
    saveRecordRealtime(finalRecord);
    enqueuePendingSync({
      id: finalRecord.id,
      type: 'DAILY_RECORD',
      action: 'UPDATE',
      payload: finalRecord,
    });
    postToSheetsWebhook(finalRecord);
  };

  const deleteRecord = (id: string) => {
    if (isReadOnly) return;
    setRecords((prev) => prev.filter((r) => r.id !== id));
    deleteRecordRealtime(id);
    enqueuePendingSync({
      id,
      type: 'DAILY_RECORD',
      action: 'DELETE',
      payload: { id },
    });
  };

  const deleteMultipleRecords = (ids: string[]) => {
    if (isReadOnly) return;
    const set = new Set(ids);
    setRecords((prev) => prev.filter((r) => !set.has(r.id)));
    ids.forEach((id) => {
      deleteRecordRealtime(id);
      enqueuePendingSync({
        id,
        type: 'DAILY_RECORD',
        action: 'DELETE',
        payload: { id },
      });
    });
  };

  const clearAllRecords = () => {
    if (isReadOnly) return;
    setRecords([]);
  };

  // Route Visited Helpers
  const setRouteVisitedStatus = (
    weekKey: string,
    vendedor: Vendedor,
    zona: Zona,
    visited: boolean
  ) => {
    if (isReadOnly) return;
    const key = `${weekKey}_${vendedor}_${zona}`;
    setRouteStatuses((prev) => ({ ...prev, [key]: visited }));
  };

  const isRouteVisited = (weekKey: string, vendedor: Vendedor, zona: Zona): boolean => {
    const key = `${weekKey}_${vendedor}_${zona}`;
    if (routeStatuses[key] !== undefined) {
      return routeStatuses[key];
    }
    return true; // default visited
  };

  // Weekly Projection Helpers
  const setWeeklyProjection = (weekKey: string, key: string, amountUSD: number) => {
    if (isReadOnly) return;
    const compositeKey = `${weekKey}_${key}`;
    setWeeklyProjections((prev) => ({ ...prev, [compositeKey]: amountUSD }));
  };

  const getWeeklyProjection = (weekKey: string, key: string): number => {
    const compositeKey = `${weekKey}_${key}`;
    return weeklyProjections[compositeKey] || 0;
  };

  // Manual Persistence & Backup Handlers
  const [lastSavedTime, setLastSavedTime] = useState<string>(() => {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  });

  const saveSystemData = () => {
    try {
      localStorage.setItem(LOCAL_STORAGE_USERS, JSON.stringify(users));
      localStorage.setItem(LOCAL_STORAGE_VENDEDORES, JSON.stringify(vendedores));
      localStorage.setItem(LOCAL_STORAGE_ZONAS, JSON.stringify(zonas));
      localStorage.setItem(LOCAL_STORAGE_VENDEDOR_ZONAS_MAP, JSON.stringify(vendedorZonasMap));
      localStorage.setItem(LOCAL_STORAGE_RECORDS, JSON.stringify(records));
      localStorage.setItem(LOCAL_STORAGE_RATES, JSON.stringify(exchangeRates));
      localStorage.setItem(LOCAL_STORAGE_ROUTES, JSON.stringify(routeStatuses));
      localStorage.setItem(LOCAL_STORAGE_PROJECTIONS, JSON.stringify(weeklyProjections));
      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLastSavedTime(nowStr);
    } catch (err) {
      console.error('Error forced saving system data:', err);
    }
  };

  const exportSystemBackup = () => {
    try {
      let portfolioMap = {};
      try {
        const pSaved = localStorage.getItem('cobranzas_fv_portfolio_details_v1');
        if (pSaved) portfolioMap = JSON.parse(pSaved);
      } catch (e) {
        console.error('Error reading portfolio details for backup', e);
      }

      const backupObj = {
        version: '2.6',
        exportDate: new Date().toISOString(),
        users,
        vendedores,
        zonas,
        vendedorZonasMap,
        records,
        exchangeRates,
        routeStatuses,
        weeklyProjections,
        portfolioMap,
        // Also support data nested structure for universal compatibility
        data: {
          dailyRecords: records,
          exchangeRates,
          weeklyProjections,
        },
      };

      const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(backupObj, null, 2));
      const downloadAnchor = document.createElement('a');
      const filename = `RESPALDO_FV_COBRANZAS_${new Date().toISOString().split('T')[0]}.json`;
      downloadAnchor.setAttribute('href', dataStr);
      downloadAnchor.setAttribute('download', filename);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
      saveSystemData();
    } catch (err) {
      console.error('Error exporting system backup:', err);
    }
  };

  const importSystemBackup = (jsonContent: string): { success: boolean; message: string } => {
    try {
      const parsed = JSON.parse(jsonContent);
      if (!parsed || typeof parsed !== 'object') {
        return { success: false, message: 'El archivo de respaldo no tiene un formato válido.' };
      }

      // Handle both flat structure and nested .data structure
      const targetRecords = Array.isArray(parsed.records)
        ? parsed.records
        : Array.isArray(parsed.data?.dailyRecords)
        ? parsed.data.dailyRecords
        : Array.isArray(parsed.dailyRecords)
        ? parsed.dailyRecords
        : null;

      const targetRates = parsed.exchangeRates || parsed.data?.exchangeRates || parsed.rates;
      const targetProjections = parsed.weeklyProjections || parsed.data?.weeklyProjections || parsed.projections;

      if (targetRecords) setRecords(targetRecords);
      if (Array.isArray(parsed.vendedores)) setVendedores(parsed.vendedores);
      if (Array.isArray(parsed.zonas)) setZonas(parsed.zonas);
      if (parsed.vendedorZonasMap) setVendedorZonasMap(parsed.vendedorZonasMap);
      if (targetRates) setExchangeRates(targetRates);
      if (parsed.routeStatuses) setRouteStatuses(parsed.routeStatuses);
      if (targetProjections) setWeeklyProjections(targetProjections);
      if (Array.isArray(parsed.users)) setUsers(parsed.users);
      if (parsed.portfolioMap) {
        try {
          localStorage.setItem('cobranzas_fv_portfolio_details_v1', JSON.stringify(parsed.portfolioMap));
        } catch (e) {
          console.error('Error saving imported portfolio map', e);
        }
      }

      const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setLastSavedTime(nowStr);

      const count = targetRecords ? targetRecords.length : 0;
      return {
        success: true,
        message: `¡Respaldo importado con éxito! Se cargaron ${count} registros de cobranza.`,
      };
    } catch (err: any) {
      return { success: false, message: `Error al leer el archivo JSON: ${err?.message || 'Formato inválido'}` };
    }
  };

  return (
    <AppContext.Provider
      value={{
        currentUser,
        users,
        setCurrentUser,
        addUser,
        updateUser,
        toggleUserActive,

        vendedores,
        zonas,
        vendedorZonasMap,
        addVendedor,
        addZona,
        assignZonaToVendedor,
        removeZonaFromVendedor,

        isMaster,
        isAnalyst,
        isProjection,
        isReadOnly,

        activeTab,
        setActiveTab,

        records,
        addRecord,
        addMultipleRecords,
        updateRecord,
        deleteRecord,
        deleteMultipleRecords,
        clearAllRecords,

        exchangeRates,
        getRateForDate,
        setRateForDate,

        routeStatuses,
        setRouteVisitedStatus,
        isRouteVisited,

        weeklyProjections,
        setWeeklyProjection,
        getWeeklyProjection,

        selectedDate,
        setSelectedDate,

        selectedWeekKey,
        setSelectedWeekKey,

        lastSavedTime,
        saveSystemData,
        exportSystemBackup,
        importSystemBackup,

        sheetsWebhookUrl,
        setSheetsWebhookUrl,
        syncAllToGoogleSheets,

        isFirebaseSyncing,
        syncStatus,
        setSyncStatus,
        syncToFirebaseCloud,
        fetchFromFirebaseCloud,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
