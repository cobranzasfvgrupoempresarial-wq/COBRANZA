import { useEffect, useState } from 'react';
import { db } from '../lib/firebase';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { DailyRecord } from '../types';

/**
 * Custom Hook para escuchar y sincronizar registros de cobranza en tiempo real desde Cloud Firestore.
 * Mantiene la copia de respaldo local (localStorage) sincronizada de forma reactiva.
 */
export function useRealtimeRecords() {
  const [dailyRecords, setDailyRecords] = useState<DailyRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db) {
      setLoading(false);
      return;
    }

    try {
      // Escuchador en tiempo real de la colección "daily_records" ordenado por fecha de creación
      const q = query(collection(db, 'daily_records'), orderBy('createdAt', 'desc'));

      const unsubscribe = onSnapshot(
        q,
        (snapshot) => {
          const records: DailyRecord[] = [];
          snapshot.forEach((doc) => {
            records.push({ id: doc.id, ...doc.data() } as DailyRecord);
          });

          // 1. Actualizamos el estado para la vista en vivo
          setDailyRecords(records);

          // 2. Mantenemos la copia local de respaldo
          localStorage.setItem('fv_daily_records', JSON.stringify(records));
          localStorage.setItem('cobranzas_fv_records_v2', JSON.stringify(records));
          setLoading(false);
        },
        (error) => {
          console.error('Error al escuchar cambios en tiempo real:', error);
          setLoading(false);
        }
      );

      // Limpieza de suscripción al desmontar
      return () => unsubscribe();
    } catch (error) {
      console.error('Error al inicializar query en tiempo real:', error);
      setLoading(false);
    }
  }, []);

  return { dailyRecords, loading };
}
