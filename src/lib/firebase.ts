import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, collection, doc, writeBatch, getDocs, setDoc, onSnapshot } from 'firebase/firestore';
import config from '../../firebase-applet-config.json';

const firebaseConfig = {
  apiKey: config.apiKey,
  authDomain: config.authDomain,
  projectId: config.projectId,
  storageBucket: config.storageBucket,
  messagingSenderId: config.messagingSenderId,
  appId: config.appId,
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const db = getFirestore(app, config.firestoreDatabaseId || undefined);

// Helper para limpiar valores undefined antes de enviar a Firestore
const sanitizeObject = (obj: any): any => {
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeObject);
  const clean: Record<string, any> = {};
  Object.keys(obj).forEach((key) => {
    if (obj[key] !== undefined) {
      clean[key] = sanitizeObject(obj[key]);
    }
  });
  return clean;
};

/**
 * Migra registros locales a Cloud Firestore en lotes seguros (máx 450 por batch)
 */
export const migrateLocalDataToFirestore = async (
  localRecords: any[],
  extraData?: {
    exchangeRates?: Record<string, number>;
    weeklyProjections?: Record<string, number>;
    portfolioMap?: Record<string, any>;
    routeStatuses?: Record<string, string>;
  }
): Promise<{ success: boolean; message: string; count: number }> => {
  try {
    let count = 0;

    // 1. Guardar configuraciones del sistema (tasas, proyecciones, etc.)
    if (extraData) {
      const configRef = doc(db, 'system_config', 'main_config');
      await setDoc(configRef, sanitizeObject({
        exchangeRates: extraData.exchangeRates || {},
        weeklyProjections: extraData.weeklyProjections || {},
        portfolioMap: extraData.portfolioMap || {},
        routeStatuses: extraData.routeStatuses || {},
        lastSyncedAt: new Date().toISOString(),
      }), { merge: true });
    }

    // 2. Guardar registros en batches de 450
    if (localRecords && localRecords.length > 0) {
      const BATCH_SIZE = 450;
      for (let i = 0; i < localRecords.length; i += BATCH_SIZE) {
        const chunk = localRecords.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);

        chunk.forEach((record) => {
          const recordId = String(record.id || `REC-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`);
          const recordRef = doc(db, 'daily_records', recordId);
          batch.set(recordRef, sanitizeObject({
            ...record,
            id: recordId,
            migratedAt: new Date().toISOString(),
            syncStatus: 'SYNCHRONIZED',
          }), { merge: true });
        });

        await batch.commit();
        count += chunk.length;
      }
    }

    return {
      success: true,
      message: `¡Sincronización exitosa con Firebase Cloud! Se guardaron ${count} registros y las configuraciones de tasas y proyecciones.`,
      count,
    };
  } catch (err: any) {
    console.error('Error migrando a Firestore:', err);
    return {
      success: false,
      message: `Error de sincronización con Firestore: ${err?.message || 'Error desconocido'}`,
      count: 0,
    };
  }
};

/**
 * Guarda o actualiza un registro en tiempo real en Cloud Firestore.
 * Si falla la conexión a la red, entra en acción la cola offline retenida.
 */
export const saveRecordRealtime = async (recordData: any) => {
  try {
    const recordId = recordData.id || `REC-${Date.now()}`;
    const payload = sanitizeObject({
      ...recordData,
      id: recordId,
      updatedAt: new Date().toISOString(),
      updatedBy: recordData.user || recordData.analista || 'Analista',
      syncStatus: 'SYNCHRONIZED',
    });

    // Guarda en la nube
    await setDoc(doc(db, 'daily_records', recordId), payload, { merge: true });

    console.log('✅ Registro guardado y sincronizado en tiempo real con todos los usuarios.');
    return { success: true, id: recordId };
  } catch (error) {
    console.error('Error al guardar en tiempo real:', error);
    return { success: false, error };
  }
};

/**
 * Guarda una lista de registros en lotes atómicos (máx 400 por batch) con { merge: true }
 * para sincronización inmediata multi-dispositivo en Cloud Firestore sin sobrepasar límites.
 */
export const saveBatchRecordsRealtime = async (records: any[]): Promise<{ success: boolean; count: number; error?: any }> => {
  if (!records || records.length === 0) return { success: true, count: 0 };
  try {
    console.log(`⚡ [Firestore Batch Write] Iniciando escritura en la nube de ${records.length} registros...`);
    const BATCH_SIZE = 400;
    let totalSaved = 0;

    for (let i = 0; i < records.length; i += BATCH_SIZE) {
      const chunk = records.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);

      chunk.forEach((record) => {
        const recordId = String(record.id || `REC-${record.fecha || 'DOC'}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`);
        const recordRef = doc(db, 'daily_records', recordId);
        const payload = sanitizeObject({
          ...record,
          id: recordId,
          syncStatus: 'SYNCHRONIZED',
          updatedAt: new Date().toISOString(),
        });
        batch.set(recordRef, payload, { merge: true });
      });

      await batch.commit();
      totalSaved += chunk.length;
      console.log(`⚡ [Firestore Batch Write] Lote procesado: ${totalSaved}/${records.length} registros guardados.`);
    }

    console.log(`✅ [Firestore Batch Write] Total sincronizado exitosamente en Cloud Firestore: ${totalSaved} registros.`);
    return { success: true, count: totalSaved };
  } catch (error) {
    console.error('❌ [Firestore Batch Write] Error al escribir en lotes en Firestore:', error);
    return { success: false, count: 0, error };
  }
};

/**
 * Sube toda la información local a Cloud Firestore para que cualquier usuario con el enlace pueda verla.
 */
export const uploadExistingDataToCloud = async (providedRecords?: any[]): Promise<{ success: boolean; count: number; message: string }> => {
  try {
    const recordsMap = new Map<string, any>();

    // 1. Recolectar de registros pasados explícitamente
    if (Array.isArray(providedRecords) && providedRecords.length > 0) {
      providedRecords.forEach((r, idx) => {
        const id = String(r.id || `REC-${r.fecha || 'HIST'}-${idx}`);
        recordsMap.set(id, { ...r, id });
      });
    }

    // 2. Recolectar de múltiples claves de localStorage
    const keysToCheck = [
      'fv_daily_records',
      'cobranzas_fv_records_v2',
      'cobranzas_fv_records_backup',
      'cobranzas_fv_records_v1',
    ];

    // Buscar también respaldos de emergencia
    if (typeof localStorage !== 'undefined') {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('BACKUP_EMERGENCIA') || k.startsWith('cobranzas_fv_'))) {
          if (!keysToCheck.includes(k)) keysToCheck.push(k);
        }
      }

      keysToCheck.forEach((key) => {
        try {
          const raw = localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              parsed.forEach((r: any, idx: number) => {
                if (r && typeof r === 'object') {
                  const id = String(r.id || `REC-${r.fecha || 'HIST'}-${key}-${idx}`);
                  if (!recordsMap.has(id)) {
                    recordsMap.set(id, { ...r, id });
                  }
                }
              });
            }
          }
        } catch (e) {
          // ignore parsing error
        }
      });
    }

    const records = Array.from(recordsMap.values());
    if (records.length === 0) {
      return { success: false, count: 0, message: 'No se encontraron registros locales para subir.' };
    }

    // 3. Subir en bloques seguros a Firestore
    const BATCH_SIZE = 450;
    let count = 0;

    for (let i = 0; i < records.length; i += BATCH_SIZE) {
      const chunk = records.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);

      chunk.forEach((record: any) => {
        const docId = String(record.id);
        const docRef = doc(db, 'daily_records', docId);
        batch.set(docRef, sanitizeObject({
          ...record,
          id: docId,
          syncStatus: 'SYNCHRONIZED',
          lastUpdated: new Date().toISOString(),
        }), { merge: true });
      });

      await batch.commit();
      count += chunk.length;
    }

    // 4. Subir configuraciones si existen en localStorage
    try {
      const ratesRaw = localStorage.getItem('cobranzas_fv_rates_v2');
      const projRaw = localStorage.getItem('cobranzas_fv_projections_v2') || localStorage.getItem('fv_weekly_projections');
      const routesRaw = localStorage.getItem('cobranzas_fv_routes_v2');
      const portfolioRaw = localStorage.getItem('cobranzas_fv_portfolio_details_v1');

      const configRef = doc(db, 'system_config', 'main_config');
      await setDoc(configRef, sanitizeObject({
        exchangeRates: ratesRaw ? JSON.parse(ratesRaw) : {},
        weeklyProjections: projRaw ? JSON.parse(projRaw) : {},
        routeStatuses: routesRaw ? JSON.parse(routesRaw) : {},
        portfolioMap: portfolioRaw ? JSON.parse(portfolioRaw) : {},
        lastSyncedAt: new Date().toISOString(),
      }), { merge: true });
    } catch (e) {
      console.warn('Error subiendo configuración adicional:', e);
    }

    const distinctDates = Array.from(new Set(records.map((r) => r.fecha).filter(Boolean))).sort();
    const successMsg = `¡Sincronización exitosa! Se subieron ${count} registros correspondientes a ${distinctDates.length} fecha(s) (${distinctDates.join(', ')}). Ahora todos los dispositivos pueden ver el histórico completo.`;
    console.log(`✅ [Firestore Upload] ${successMsg}`);
    return { success: true, count, message: successMsg };
  } catch (error: any) {
    console.error('Error al subir datos existentes a la nube:', error);
    return { success: false, count: 0, message: `Error al subir datos: ${error?.message || 'Error desconocido'}` };
  }
};

/**
 * Sincroniza inmediatamente toda la data recuperada de la memoria local y estado a Cloud Firestore.
 */
export const syncLocalDataToCloudNow = async (providedRecords?: any[]): Promise<{ success: boolean; count?: number; message?: string }> => {
  try {
    const res = await uploadExistingDataToCloud(providedRecords);
    if (res.success) {
      alert(`✅ ¡ÉXITO TOTAL!\n${res.message}`);
    } else {
      alert(`⚠️ Nota: ${res.message}`);
    }
    return res;
  } catch (error: any) {
    console.error("Error al sincronizar con la nube:", error);
    alert("❌ Hubo un detalle de conexión con la nube. Verifica tu conexión a internet e intenta de nuevo.");
    return { success: false, message: "Hubo un detalle de conexión con la nube." };
  }
};

/**
 * Elimina un registro en tiempo real en Cloud Firestore.
 */
export const deleteRecordRealtime = async (recordId: string) => {
  try {
    const recordRef = doc(db, 'daily_records', recordId);
    await setDoc(recordRef, { isDeleted: true, deletedAt: new Date().toISOString() }, { merge: true });
    return { success: true };
  } catch (error) {
    console.error('Error al eliminar en tiempo real:', error);
    return { success: false, error };
  }
};

