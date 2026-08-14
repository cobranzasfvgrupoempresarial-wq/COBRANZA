import {
  LOCAL_STORAGE_RECORDS,
  LOCAL_STORAGE_RATES,
  LOCAL_STORAGE_PROJECTIONS,
  LOCAL_STORAGE_ROUTES,
  LOCAL_STORAGE_USERS,
  LOCAL_STORAGE_VENDEDORES,
  LOCAL_STORAGE_ZONAS,
  LOCAL_STORAGE_VENDEDOR_ZONAS_MAP,
} from '../lib/constants';

const LAST_BACKUP_KEY = 'fv_last_daily_backup_date';

/**
 * Ejecuta el respaldo silencioso de emergencia:
 * 1. Guarda una instantánea completa en la ranura de emergencia de LocalStorage.
 * 2. Genera y descarga el archivo JSON de respaldo de la jornada.
 */
export const executeSilentBackup = () => {
  try {
    const rawRecords = localStorage.getItem(LOCAL_STORAGE_RECORDS) || localStorage.getItem('fv_daily_records');
    const rawRates = localStorage.getItem(LOCAL_STORAGE_RATES) || localStorage.getItem('fv_exchange_rates');
    const rawProjections = localStorage.getItem(LOCAL_STORAGE_PROJECTIONS) || localStorage.getItem('fv_weekly_projections');
    const rawRoutes = localStorage.getItem(LOCAL_STORAGE_ROUTES);
    const rawPortfolio = localStorage.getItem('cobranzas_fv_portfolio_details_v1');
    const rawUsers = localStorage.getItem(LOCAL_STORAGE_USERS);
    const rawVendedores = localStorage.getItem(LOCAL_STORAGE_VENDEDORES);
    const rawZonas = localStorage.getItem(LOCAL_STORAGE_ZONAS);
    const rawVendedorZonasMap = localStorage.getItem(LOCAL_STORAGE_VENDEDOR_ZONAS_MAP);

    const parsedRecords = rawRecords ? JSON.parse(rawRecords) : [];
    const parsedRates = rawRates ? JSON.parse(rawRates) : {};
    const parsedProjections = rawProjections ? JSON.parse(rawProjections) : {};
    const parsedRoutes = rawRoutes ? JSON.parse(rawRoutes) : {};
    const parsedPortfolio = rawPortfolio ? JSON.parse(rawPortfolio) : {};
    const parsedUsers = rawUsers ? JSON.parse(rawUsers) : [];

    const todayStr = new Date().toISOString().slice(0, 10);

    const fullBackup = {
      backupDate: new Date().toISOString(),
      type: 'AUTOMATIC_DAILY_CRON',
      company: 'FV GRUPO EMPRESARIAL',
      systemVersion: '2.6-enterprise',
      records: parsedRecords,
      exchangeRates: parsedRates,
      weeklyProjections: parsedProjections,
      routeStatuses: parsedRoutes,
      portfolioMap: parsedPortfolio,
      users: parsedUsers,
      vendedores: rawVendedores ? JSON.parse(rawVendedores) : undefined,
      zonas: rawZonas ? JSON.parse(rawZonas) : undefined,
      vendedorZonasMap: rawVendedorZonasMap ? JSON.parse(rawVendedorZonasMap) : undefined,
      payload: {
        dailyRecords: parsedRecords,
        exchangeRates: parsedRates,
        weeklyProjections: parsedProjections,
      },
    };

    // 1. Guardar en ranura especial de restauración de emergencia en navegador
    try {
      localStorage.setItem(`BACKUP_EMERGENCIA_${todayStr}`, JSON.stringify(fullBackup));
    } catch (e) {
      console.warn('[AutoBackupCron] No se pudo escribir copia de emergencia completa en LocalStorage:', e);
    }

    // 2. Disparar descarga del JSON de respaldo
    const blob = new Blob([JSON.stringify(fullBackup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `RESPALDO_AUTOMATICO_COBRANZAS_${todayStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    console.log(`✅ [AutoBackupCron] Respaldo diario automático generado con éxito para la fecha: ${todayStr}`);
    return true;
  } catch (error) {
    console.error('❌ [AutoBackupCron] Error ejecutando respaldo silencioso:', error);
    return false;
  }
};

/**
 * Inicializa el monitor de respaldo automático diario (Cron).
 * Verifica periódicamente si ya se realizó el respaldo de cierre de jornada (a partir de las 5:00 PM / 17:00 hs).
 */
export const initAutoBackupCron = (checkIntervalMs = 1000 * 60 * 15) => {
  const checkAndRun = () => {
    const lastBackupDate = localStorage.getItem(LAST_BACKUP_KEY);
    const today = new Date().toISOString().slice(0, 10);

    // Si hoy no se ha generado el respaldo diario automático
    if (lastBackupDate !== today) {
      const currentHour = new Date().getHours();

      // Ejecutar automáticamente a partir de las 5:00 PM (17:00 hs)
      if (currentHour >= 17) {
        const success = executeSilentBackup();
        if (success) {
          localStorage.setItem(LAST_BACKUP_KEY, today);
        }
      }
    }
  };

  // Verificación inmediata al iniciar
  checkAndRun();

  // Verificación periódica
  const intervalId = setInterval(checkAndRun, checkIntervalMs);

  return () => clearInterval(intervalId);
};
