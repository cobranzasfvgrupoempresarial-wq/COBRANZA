import { useEffect, useRef } from 'react';

/**
 * Custom Hook para auto-guardado reactivo con debounce y control de timestamps.
 * Previene escrituras redundantes y asegura persistencia local inmediata ante cualquier cambio de estado.
 */
export const useAutoSave = (data: any, storageKey: string, delayMs = 500) => {
  const isFirstRender = useRef(true);

  useEffect(() => {
    // Evitar sobreescritura con estado vacío en el primer render antes de hidratar
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    if (data === undefined || data === null) return;

    const timeoutId = setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(data));
        localStorage.setItem(`${storageKey}_last_autosave`, new Date().toISOString());
        console.log(`[AutoSave] Respaldo automático local actualizado: ${storageKey}`);
      } catch (error) {
        console.error(`[AutoSave] Error al guardar copia local (${storageKey}):`, error);
      }
    }, delayMs);

    return () => clearTimeout(timeoutId);
  }, [data, storageKey, delayMs]);
};
