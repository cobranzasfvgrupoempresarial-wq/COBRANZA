import { db } from './firebase';
import { doc, setDoc, writeBatch } from 'firebase/firestore';
import { DailyRecord } from '../types';

export const PENDING_SYNC_QUEUE_KEY = 'cobranzas_fv_pending_sync_queue_v1';

export interface PendingQueueItem {
  id: string;
  type: 'DAILY_RECORD' | 'EXCHANGE_RATE' | 'PROJECTION' | 'SYSTEM_CONFIG';
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  payload: any;
  timestamp: string;
  retryCount: number;
}

/**
 * Añade un elemento a la cola de sincronización pendiente
 */
export const enqueuePendingSync = (item: Omit<PendingQueueItem, 'timestamp' | 'retryCount'>) => {
  try {
    const raw = localStorage.getItem(PENDING_SYNC_QUEUE_KEY);
    const queue: PendingQueueItem[] = raw ? JSON.parse(raw) : [];
    
    // Evitar duplicados por ID de registro
    const filtered = queue.filter(q => q.id !== item.id);
    filtered.push({
      ...item,
      timestamp: new Date().toISOString(),
      retryCount: 0
    });

    localStorage.setItem(PENDING_SYNC_QUEUE_KEY, JSON.stringify(filtered));
    console.log(`[OfflineQueue] Elemento añadido a la cola pendiente (${item.type}):`, item.id);
  } catch (err) {
    console.error('[OfflineQueue] Error al encolar item offline:', err);
  }
};

/**
 * Obtiene todos los elementos pendientes en la cola
 */
export const getPendingSyncQueue = (): PendingQueueItem[] => {
  try {
    const raw = localStorage.getItem(PENDING_SYNC_QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
};

/**
 * Procesa y sincroniza todos los elementos de la cola con Cloud Firestore
 */
export const syncPendingBatchToFirestore = async (): Promise<{ success: boolean; syncedCount: number; remainingCount: number; message: string }> => {
  const queue = getPendingSyncQueue();
  if (queue.length === 0) {
    return { success: true, syncedCount: 0, remainingCount: 0, message: 'No hay elementos pendientes por sincronizar.' };
  }

  console.log(`🌐 [OfflineSync] Intentando procesar ${queue.length} elementos retenidos...`);
  const failedItems: PendingQueueItem[] = [];
  let syncedCount = 0;

  // Procesamos en lotes de Firestore (máx 450)
  const BATCH_SIZE = 450;
  for (let i = 0; i < queue.length; i += BATCH_SIZE) {
    const chunk = queue.slice(i, i + BATCH_SIZE);
    const batch = writeBatch(db);

    chunk.forEach((item) => {
      if (item.type === 'DAILY_RECORD') {
        const recordRef = doc(db, 'daily_records', item.id);
        if (item.action === 'DELETE') {
          batch.delete(recordRef);
        } else {
          batch.set(recordRef, {
            ...item.payload,
            syncStatus: 'SYNCHRONIZED',
            syncedAt: new Date().toISOString(),
          }, { merge: true });
        }
      } else if (item.type === 'SYSTEM_CONFIG') {
        const configRef = doc(db, 'system_config', 'main_config');
        batch.set(configRef, {
          ...item.payload,
          lastSyncedAt: new Date().toISOString(),
        }, { merge: true });
      }
    });

    try {
      await batch.commit();
      syncedCount += chunk.length;
    } catch (err) {
      console.error('[OfflineSync] Error al commitear lote en Firestore:', err);
      // Si falla este lote, incrementamos contador de reintentos y lo mantenemos
      chunk.forEach(item => {
        failedItems.push({
          ...item,
          retryCount: (item.retryCount || 0) + 1
        });
      });
    }
  }

  // Actualizar la cola con los que hayan fallado
  if (failedItems.length > 0) {
    localStorage.setItem(PENDING_SYNC_QUEUE_KEY, JSON.stringify(failedItems));
  } else {
    localStorage.removeItem(PENDING_SYNC_QUEUE_KEY);
  }

  return {
    success: failedItems.length === 0,
    syncedCount,
    remainingCount: failedItems.length,
    message: failedItems.length === 0 
      ? `✅ Sincronización offline exitosa: ${syncedCount} elementos guardados en la nube.` 
      : `⚠️ Se sincronizaron ${syncedCount} elementos. Quedan ${failedItems.length} pendientes.`,
  };
};

/**
 * Registra los listeners automáticos de conectividad (Online/Offline)
 */
export const initOfflineSyncListener = (
  onSyncCallback?: (msg: string) => void,
  onStatusChange?: (status: 'synced' | 'pending' | 'offline') => void
) => {
  const handleOnline = async () => {
    console.log('🌐 [Network] Conexión a Internet restablecida. Verificando cola de pendientes...');
    if (onStatusChange) onStatusChange('pending');
    
    const queue = getPendingSyncQueue();
    if (queue.length > 0) {
      const res = await syncPendingBatchToFirestore();
      console.log(res.message);
      if (onSyncCallback) onSyncCallback(res.message);
    }
    
    if (onStatusChange) onStatusChange('synced');
  };

  const handleOffline = () => {
    console.log('⚠️ [Network] Conexión perdida. Operando en modo offline...');
    if (onStatusChange) onStatusChange('offline');
  };

  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);

  // Ejecutar verificación inmediata al cargar por si quedaron pendientes de una sesión anterior
  if (navigator.onLine) {
    handleOnline();
  } else {
    handleOffline();
  }

  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
};
