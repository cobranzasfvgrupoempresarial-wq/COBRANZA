import React, { useState } from 'react';
import { db } from '../lib/firebase';
import { doc, writeBatch } from 'firebase/firestore';
import { RefreshCw, Database, CheckCircle2, AlertCircle } from 'lucide-react';

export const RestoreAndSyncData = ({ onRestoreComplete }: { onRestoreComplete?: () => void }) => {
  const [isRestoring, setIsRestoring] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusType, setStatusType] = useState<'success' | 'warning' | 'error' | 'info'>('info');

  const executeFullDataRestoration = async () => {
    setIsRestoring(true);
    setStatusType('info');
    setStatusMessage('Buscando registros históricos en la memoria local...');

    try {
      // 1. Recuperar los datos guardados en las distintas ranuras locales de la app
      const rawRecordsV1 = localStorage.getItem('fv_daily_records');
      const rawRecordsV2 = localStorage.getItem('cobranzas_fv_records_v2');
      const rawBackup = localStorage.getItem(`BACKUP_EMERGENCIA_${new Date().toISOString().slice(0, 10)}`);

      let combinedRecords: any[] = [];

      if (rawRecordsV1) {
        try {
          const parsed = JSON.parse(rawRecordsV1);
          if (Array.isArray(parsed)) combinedRecords = [...combinedRecords, ...parsed];
        } catch (e) {
          console.warn('Error parsing rawRecordsV1', e);
        }
      }

      if (rawRecordsV2) {
        try {
          const parsed = JSON.parse(rawRecordsV2);
          if (Array.isArray(parsed)) combinedRecords = [...combinedRecords, ...parsed];
        } catch (e) {
          console.warn('Error parsing rawRecordsV2', e);
        }
      }

      if (rawBackup) {
        try {
          const parsedBackup = JSON.parse(rawBackup);
          if (parsedBackup.data?.dailyRecords && Array.isArray(parsedBackup.data.dailyRecords)) {
            combinedRecords = [...combinedRecords, ...parsedBackup.data.dailyRecords];
          }
        } catch (e) {
          console.warn('Error parsing rawBackup', e);
        }
      }

      // 2. Deduplicar registros para no repetir cobros existentes
      const uniqueRecordsMap = new Map<string, any>();
      combinedRecords.forEach((record) => {
        if (!record) return;
        // Generar llave única basada en ID o combinación de comprobante/fecha
        const key = record.id || `${record.fecha || 's-f'}-${record.referencia || record.cliente || Math.random()}`;
        if (!uniqueRecordsMap.has(key)) {
          uniqueRecordsMap.set(key, record);
        }
      });

      const finalRecordsToUpload = Array.from(uniqueRecordsMap.values());

      if (finalRecordsToUpload.length === 0) {
        setStatusType('warning');
        setStatusMessage('⚠️ No se encontraron registros locales pendientes por subir.');
        setIsRestoring(false);
        return;
      }

      setStatusMessage(`Subiendo ${finalRecordsToUpload.length} registros históricos a la nube...`);

      // 3. Subir en Lotes (Batches) de máx 450 a Cloud Firestore
      const BATCH_SIZE = 450;
      for (let i = 0; i < finalRecordsToUpload.length; i += BATCH_SIZE) {
        const chunk = finalRecordsToUpload.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);

        chunk.forEach((record) => {
          const docId = String(record.id || `REC-HISTORICO-${Math.random().toString(36).substring(2, 9)}`);
          const docRef = doc(db, 'daily_records', docId);

          // Limpiar valores undefined para evitar rechazos en Firestore
          const sanitizedRecord: Record<string, any> = {};
          Object.keys(record).forEach((k) => {
            if (record[k] !== undefined) {
              sanitizedRecord[k] = record[k];
            }
          });

          batch.set(
            docRef,
            {
              ...sanitizedRecord,
              id: docId,
              restoredAt: new Date().toISOString(),
              syncStatus: 'SYNCHRONIZED',
              status: record.status || 'CONCILIADO',
            },
            { merge: true } // Merge asegura que no sobrescriba de forma destructiva
          );
        });

        await batch.commit();
      }

      setStatusType('success');
      setStatusMessage(`✅ ¡ÉXITO! ${finalRecordsToUpload.length} registros restaurados y sincronizados en la nube.`);
      setIsRestoring(false);

      if (onRestoreComplete) {
        onRestoreComplete();
      }
    } catch (error) {
      console.error('Error durante la restauración:', error);
      setStatusType('error');
      setStatusMessage('❌ Error al restaurar datos. Por favor reintenta.');
      setIsRestoring(false);
    }
  };

  return (
    <div className="bg-amber-500/10 border border-amber-500/30 p-4 rounded-xl mb-6 shadow-sm">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-start space-x-3">
          <div className="p-2 bg-amber-500/20 rounded-lg text-amber-400 mt-0.5 shrink-0">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-amber-300 font-bold text-sm sm:text-base flex items-center gap-2">
              Restaura tu Información Histórica
            </h3>
            <p className="text-slate-400 text-xs mt-0.5 max-w-xl">
              Presiona este botón desde la computadora principal para consolidar y enviar los días anteriores a la nube para todos los usuarios.
            </p>
          </div>
        </div>

        <button
          onClick={executeFullDataRestoration}
          disabled={isRestoring}
          className="bg-amber-600 hover:bg-amber-500 text-white font-semibold text-xs px-4 py-2.5 rounded-lg transition-all shadow-sm disabled:opacity-50 flex items-center space-x-2 shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRestoring ? 'animate-spin' : ''}`} />
          <span>{isRestoring ? 'Restaurando...' : 'Restaurar y Sincronizar Histórico'}</span>
        </button>
      </div>

      {statusMessage && (
        <div
          className={`mt-3 text-xs font-semibold p-2.5 rounded-lg flex items-center space-x-2 ${
            statusType === 'success'
              ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-500/30'
              : statusType === 'error'
              ? 'bg-rose-950/80 text-rose-300 border border-rose-500/30'
              : statusType === 'warning'
              ? 'bg-amber-950/80 text-amber-300 border border-amber-500/30'
              : 'bg-slate-800 text-slate-200 border border-slate-700'
          }`}
        >
          {statusType === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-400" />
          )}
          <span>{statusMessage}</span>
        </div>
      )}
    </div>
  );
};
