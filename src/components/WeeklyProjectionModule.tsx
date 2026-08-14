import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Vendedor, Zona } from '../types';
import {
  formatCurrencyUSD,
  getWeekCycleForDate,
  getDaysForWeekCycle,
  round2,
  exportToExcel,
} from '../lib/utils';
import {
  Target,
  Calendar,
  Save,
  Copy,
  RotateCcw,
  Download,
  CheckCircle2,
  TrendingUp,
  DollarSign,
  Building2,
  Users,
  Info,
  Sparkles,
  Calculator,
  RefreshCw,
} from 'lucide-react';

interface PortfolioRowState {
  deudaTotal: number;
  carteraVencida: number;
  facturasVencidas: number;
  carteraRecuperar: number;
  proyeccionSemanal: number;
}

// Initial defaults based on the exact user reference spreadsheet (Fecha 01/08/2026)
const INITIAL_PORTFOLIO_DEFAULTS: Record<string, PortfolioRowState> = {
  // KEVIN
  'KEVIN_BARINAS-BARINITAS': { deudaTotal: 31485.19, carteraVencida: 2779.49, facturasVencidas: 7, carteraRecuperar: 5747.77, proyeccionSemanal: 8527.26 },
  'KEVIN_SAN RAFAEL': { deudaTotal: 6495.84, carteraVencida: 1197.46, facturasVencidas: 6, carteraRecuperar: 5298.38, proyeccionSemanal: 6495.84 },
  'KEVIN_SAN CARLOS': { deudaTotal: 24249.44, carteraVencida: 6735.94, facturasVencidas: 13, carteraRecuperar: 17225.45, proyeccionSemanal: 23961.39 },
  'KEVIN_KEVIN PERSONAL': { deudaTotal: 4535.65, carteraVencida: 1329.76, facturasVencidas: 15, carteraRecuperar: 1188.66, proyeccionSemanal: 2518.42 },
  // LUIS VALLEZ
  'LUIS VALLEZ_BOCONO': { deudaTotal: 27527.69, carteraVencida: 4094.68, facturasVencidas: 11, carteraRecuperar: 7920.12, proyeccionSemanal: 12014.80 },
  'LUIS VALLEZ_GUANARE': { deudaTotal: 45114.59, carteraVencida: 8358.31, facturasVencidas: 24, carteraRecuperar: 9112.35, proyeccionSemanal: 17470.66 },
  // GREGORI
  'GREGORI_ACARIGUA': { deudaTotal: 31952.91, carteraVencida: 14554.37, facturasVencidas: 36, carteraRecuperar: 5930.29, proyeccionSemanal: 20484.66 },
  'GREGORI_TUREN': { deudaTotal: 18341.59, carteraVencida: 4241.12, facturasVencidas: 19, carteraRecuperar: 8416.83, proyeccionSemanal: 12657.95 },
  'GREGORI_YARACUY': { deudaTotal: 18154.43, carteraVencida: 6320.55, facturasVencidas: 16, carteraRecuperar: 960.36, proyeccionSemanal: 7280.91 },
  // ALEJANDRO
  'ALEJANDRO_SABANETA-BARINAS': { deudaTotal: 14389.01, carteraVencida: 4940.01, facturasVencidas: 26, carteraRecuperar: 8705.20, proyeccionSemanal: 13645.21 },
  'ALEJANDRO_VALERA': { deudaTotal: 17896.11, carteraVencida: 741.89, facturasVencidas: 6, carteraRecuperar: 4605.35, proyeccionSemanal: 5347.24 },
  // LUIS RAMIREZ
  'LUIS RAMIREZ_LA PUERTA': { deudaTotal: 17850.01, carteraVencida: 3969.45, facturasVencidas: 6, carteraRecuperar: 2765.36, proyeccionSemanal: 6734.81 },
  // YOEL
  'YOEL_RIO ACARIGUA': { deudaTotal: 18463.82, carteraVencida: 2328.21, facturasVencidas: 7, carteraRecuperar: 14712.21, proyeccionSemanal: 17040.42 },
  // TIENDAS FV
  'FV_BODEGON': { deudaTotal: 61795.85, carteraVencida: 20640.32, facturasVencidas: 279, carteraRecuperar: 9942.80, proyeccionSemanal: 30583.12 },
  'FV_FARMACIA': { deudaTotal: 7618.15, carteraVencida: 4527.95, facturasVencidas: 113, carteraRecuperar: 1524.53, proyeccionSemanal: 6052.48 },
  'FV_ESPIGA': { deudaTotal: 32478.35, carteraVencida: 3028.49, facturasVencidas: 164, carteraRecuperar: 1582.46, proyeccionSemanal: 4610.95 },
};

const LOCAL_STORAGE_KEY_PORTFOLIO = 'cobranzas_fv_portfolio_details_v1';

export const WeeklyProjectionModule: React.FC = () => {
  const {
    records,
    vendedores,
    vendedorZonasMap,
    setWeeklyProjection,
    getWeeklyProjection,
    selectedWeekKey,
    setSelectedWeekKey,
    saveSystemData,
  } = useApp();

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Portfolio local state persistent map: `${weekKey}_${projKey}` -> PortfolioRowState
  const [portfolioMap, setPortfolioMap] = useState<Record<string, PortfolioRowState>>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY_PORTFOLIO);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error('Error loading portfolio map', e);
    }
    return {};
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Generate available week cycle choices (past 4 weeks, current, next 2 weeks)
  const availableWeeks = useMemo(() => {
    const list: Array<{ weekKey: string; label: string; saturdayStr: string }> = [];
    const baseDate = new Date('2026-08-01');

    for (let offset = -4; offset <= 3; offset++) {
      const d = new Date(baseDate);
      d.setDate(baseDate.getDate() + offset * 7);
      const cycle = getWeekCycleForDate(d.toISOString().split('T')[0]);
      if (!list.some((w) => w.weekKey === cycle.weekKey)) {
        list.push({
          weekKey: cycle.weekKey,
          label: cycle.label,
          saturdayStr: cycle.startStr,
        });
      }
    }
    return list;
  }, []);

  // Active Week Cycle Object
  const currentCycle = useMemo(() => {
    const found = availableWeeks.find((w) => w.weekKey === selectedWeekKey);
    if (found) {
      return getWeekCycleForDate(found.saturdayStr);
    }
    return getWeekCycleForDate('2026-08-01');
  }, [availableWeeks, selectedWeekKey]);

  // Days in selected week cycle
  const weekDays = useMemo(() => {
    return getDaysForWeekCycle(currentCycle.startStr);
  }, [currentCycle]);

  // Filter records in current selected week
  const weekRecords = useMemo(() => {
    return records.filter((r) => weekDays.includes(r.fecha));
  }, [records, weekDays]);

  // Helper to get or initialize row portfolio details
  const getRowPortfolio = (projKey: string): PortfolioRowState => {
    const compositeKey = `${currentCycle.weekKey}_${projKey}`;
    if (portfolioMap[compositeKey]) {
      return portfolioMap[compositeKey];
    }
    // Fallback to initial defaults if available
    if (INITIAL_PORTFOLIO_DEFAULTS[projKey]) {
      return INITIAL_PORTFOLIO_DEFAULTS[projKey];
    }
    return {
      deudaTotal: 0,
      carteraVencida: 0,
      facturasVencidas: 0,
      carteraRecuperar: 0,
      proyeccionSemanal: getWeeklyProjection(currentCycle.weekKey, projKey) || 0,
    };
  };

  // Update field in portfolio map & sync with AppContext weeklyProjections
  const updatePortfolioRow = (
    projKey: string,
    field: keyof PortfolioRowState,
    value: number,
    autoCalcProjection: boolean = false
  ) => {
    const current = getRowPortfolio(projKey);
    const updated = { ...current, [field]: value };

    // If updating Cartera Vencida or Cartera a Recuperar, auto-calculate Proyección = Vencida + Recuperar
    if (autoCalcProjection || field === 'carteraVencida' || field === 'carteraRecuperar') {
      updated.proyeccionSemanal = round2(updated.carteraVencida + updated.carteraRecuperar);
    }

    const compositeKey = `${currentCycle.weekKey}_${projKey}`;
    const newMap = { ...portfolioMap, [compositeKey]: updated };
    setPortfolioMap(newMap);
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY_PORTFOLIO, JSON.stringify(newMap));
    } catch (e) {
      console.error(e);
    }

    // Always update AppContext projection
    setWeeklyProjection(currentCycle.weekKey, projKey, updated.proyeccionSemanal);
  };

  // Recalculate projections for all rows in current week: Proyección = Cartera Vencida + Cartera a Recuperar
  const handleAutoCalculateAll = () => {
    const newMap = { ...portfolioMap };
    let count = 0;

    const allKeys = Object.keys(INITIAL_PORTFOLIO_DEFAULTS);
    allKeys.forEach((projKey) => {
      const compositeKey = `${currentCycle.weekKey}_${projKey}`;
      const current = newMap[compositeKey] || INITIAL_PORTFOLIO_DEFAULTS[projKey];
      const newProj = round2((current.carteraVencida || 0) + (current.carteraRecuperar || 0));

      const updated = { ...current, proyeccionSemanal: newProj };
      newMap[compositeKey] = updated;
      setWeeklyProjection(currentCycle.weekKey, projKey, newProj);
      count++;
    });

    setPortfolioMap(newMap);
    localStorage.setItem(LOCAL_STORAGE_KEY_PORTFOLIO, JSON.stringify(newMap));
    saveSystemData();
    showToast(`Se recalcularon ${count} proyecciones (Cartera Vencida + Cartera a Recuperar).`);
  };

  // Mayorista Vendors list
  const mayoristaVendors = useMemo(() => {
    return vendedores.filter((v) => v !== 'FV');
  }, [vendedores]);

  // Build Route Projections Data structure for Canal Mayorista matching reference table
  const mayoristaTableData = useMemo(() => {
    const list: Array<{
      vendedor: Vendedor;
      zona: Zona;
      projKey: string;
      deudaTotal: number;
      carteraVencida: number;
      facturasVencidas: number;
      carteraRecuperar: number;
      proyeccionSemanal: number;
      realUSD: number;
      brechaUSD: number;
      pct: number;
    }> = [];

    mayoristaVendors.forEach((vendedor) => {
      const zonas = vendedorZonasMap[vendedor] || [];
      zonas.forEach((zona) => {
        const projKey = `${vendedor}_${zona}`;
        const pf = getRowPortfolio(projKey);

        const realUSD = round2(
          weekRecords
            .filter((r) => {
              const rVend = (r.vendedor || '').trim().toUpperCase();
              const rZona = (r.zona || '').trim().toUpperCase();
              return rVend === vendedor.trim().toUpperCase() && rZona === zona.trim().toUpperCase();
            })
            .reduce((acc, r) => acc + (r.montoUSD || 0), 0)
        );

        const brechaUSD = round2(realUSD - pf.proyeccionSemanal);
        const pct = pf.proyeccionSemanal > 0 ? round2((realUSD / pf.proyeccionSemanal) * 100) : (realUSD > 0 ? 100 : 0);

        list.push({
          vendedor,
          zona,
          projKey,
          deudaTotal: pf.deudaTotal,
          carteraVencida: pf.carteraVencida,
          facturasVencidas: pf.facturasVencidas,
          carteraRecuperar: pf.carteraRecuperar,
          proyeccionSemanal: pf.proyeccionSemanal,
          realUSD,
          brechaUSD,
          pct,
        });
      });
    });

    return list;
  }, [mayoristaVendors, vendedorZonasMap, weekRecords, portfolioMap, currentCycle.weekKey]);

  // Build Store Projections Data structure for Canal Tiendas FV
  const tiendaTableData = useMemo(() => {
    const tiendasList: Array<{ name: 'BODEGON' | 'FARMACIA' | 'ESPIGA'; label: string }> = [
      { name: 'BODEGON', label: 'BODEGON' },
      { name: 'FARMACIA', label: 'FARMACIA' },
      { name: 'ESPIGA', label: 'ESPIGA' },
    ];

    return tiendasList.map((item) => {
      const projKey = `FV_${item.name}`;
      const pf = getRowPortfolio(projKey);

      const realUSD = round2(
        weekRecords
          .filter((r) => {
            const rVend = (r.vendedor || '').trim().toUpperCase();
            const rTienda = (r.tienda || '').trim().toUpperCase();
            const rZona = (r.zona || '').trim().toUpperCase();
            const rCliente = (r.cliente || '').trim().toUpperCase();

            const isFV = rVend === 'FV' || rZona === 'FV';
            const matchesTienda =
              rTienda.includes(item.name) || rZona.includes(item.name) || rCliente.includes(item.name);

            const isUntaggedFVDefault =
              isFV &&
              item.name === 'BODEGON' &&
              !rTienda.includes('FARMACIA') &&
              !rTienda.includes('ESPIGA') &&
              !rZona.includes('FARMACIA') &&
              !rZona.includes('ESPIGA');

            return matchesTienda || isUntaggedFVDefault;
          })
          .reduce((acc, r) => acc + (r.montoUSD || 0), 0)
      );

      const brechaUSD = round2(realUSD - pf.proyeccionSemanal);
      const pct = pf.proyeccionSemanal > 0 ? round2((realUSD / pf.proyeccionSemanal) * 100) : (realUSD > 0 ? 100 : 0);

      return {
        vendedor: 'FV' as Vendedor,
        zona: item.label as Zona,
        projKey,
        deudaTotal: pf.deudaTotal,
        carteraVencida: pf.carteraVencida,
        facturasVencidas: pf.facturasVencidas,
        carteraRecuperar: pf.carteraRecuperar,
        proyeccionSemanal: pf.proyeccionSemanal,
        realUSD,
        brechaUSD,
        pct,
      };
    });
  }, [weekRecords, portfolioMap, currentCycle.weekKey]);

  // Mayorista Totals
  const mayoristaTotals = useMemo(() => {
    return {
      deudaTotal: round2(mayoristaTableData.reduce((acc, r) => acc + r.deudaTotal, 0)),
      carteraVencida: round2(mayoristaTableData.reduce((acc, r) => acc + r.carteraVencida, 0)),
      facturasVencidas: mayoristaTableData.reduce((acc, r) => acc + r.facturasVencidas, 0),
      carteraRecuperar: round2(mayoristaTableData.reduce((acc, r) => acc + r.carteraRecuperar, 0)),
      proyeccionSemanal: round2(mayoristaTableData.reduce((acc, r) => acc + r.proyeccionSemanal, 0)),
      realUSD: round2(mayoristaTableData.reduce((acc, r) => acc + r.realUSD, 0)),
    };
  }, [mayoristaTableData]);

  // Tiendas Totals
  const tiendasTotals = useMemo(() => {
    return {
      deudaTotal: round2(tiendaTableData.reduce((acc, r) => acc + r.deudaTotal, 0)),
      carteraVencida: round2(tiendaTableData.reduce((acc, r) => acc + r.carteraVencida, 0)),
      facturasVencidas: tiendaTableData.reduce((acc, r) => acc + r.facturasVencidas, 0),
      carteraRecuperar: round2(tiendaTableData.reduce((acc, r) => acc + r.carteraRecuperar, 0)),
      proyeccionSemanal: round2(tiendaTableData.reduce((acc, r) => acc + r.proyeccionSemanal, 0)),
      realUSD: round2(tiendaTableData.reduce((acc, r) => acc + r.realUSD, 0)),
    };
  }, [tiendaTableData]);

  // Grand Totals
  const grandTotals = useMemo(() => {
    const deudaTotal = round2(mayoristaTotals.deudaTotal + tiendasTotals.deudaTotal);
    const carteraVencida = round2(mayoristaTotals.carteraVencida + tiendasTotals.carteraVencida);
    const facturasVencidas = mayoristaTotals.facturasVencidas + tiendasTotals.facturasVencidas;
    const carteraRecuperar = round2(mayoristaTotals.carteraRecuperar + tiendasTotals.carteraRecuperar);
    const proyeccionSemanal = round2(mayoristaTotals.proyeccionSemanal + tiendasTotals.proyeccionSemanal);
    const realUSD = round2(mayoristaTotals.realUSD + tiendasTotals.realUSD);
    const pct = proyeccionSemanal > 0 ? round2((realUSD / proyeccionSemanal) * 100) : (realUSD > 0 ? 100 : 0);

    return {
      deudaTotal,
      carteraVencida,
      facturasVencidas,
      carteraRecuperar,
      proyeccionSemanal,
      realUSD,
      pct,
    };
  }, [mayoristaTotals, tiendasTotals]);

  // Reset to initial reference spreadsheet defaults
  const handleResetToDefaults = () => {
    if (!window.confirm('¿Desea restaurar todas las carteras y proyecciones con los datos exactos del Reporte Consolidado de Referencia?')) {
      return;
    }

    const newMap = { ...portfolioMap };
    Object.entries(INITIAL_PORTFOLIO_DEFAULTS).forEach(([projKey, defaults]) => {
      const compositeKey = `${currentCycle.weekKey}_${projKey}`;
      newMap[compositeKey] = { ...defaults };
      setWeeklyProjection(currentCycle.weekKey, projKey, defaults.proyeccionSemanal);
    });

    setPortfolioMap(newMap);
    localStorage.setItem(LOCAL_STORAGE_KEY_PORTFOLIO, JSON.stringify(newMap));
    saveSystemData();
    showToast('Datos de Cartera y Proyección restaurados con la plantilla oficial.');
  };

  // Copy Projections from Previous Week Cycle
  const handleCopyFromPreviousWeek = () => {
    const currIdx = availableWeeks.findIndex((w) => w.weekKey === currentCycle.weekKey);
    if (currIdx <= 0) {
      showToast('No hay una semana previa disponible en la lista.');
      return;
    }

    const prevWeekKey = availableWeeks[currIdx - 1].weekKey;
    const newMap = { ...portfolioMap };
    let count = 0;

    Object.keys(INITIAL_PORTFOLIO_DEFAULTS).forEach((projKey) => {
      const prevCompositeKey = `${prevWeekKey}_${projKey}`;
      const currCompositeKey = `${currentCycle.weekKey}_${projKey}`;

      if (newMap[prevCompositeKey]) {
        newMap[currCompositeKey] = { ...newMap[prevCompositeKey] };
        setWeeklyProjection(currentCycle.weekKey, projKey, newMap[prevCompositeKey].proyeccionSemanal);
        count++;
      }
    });

    setPortfolioMap(newMap);
    localStorage.setItem(LOCAL_STORAGE_KEY_PORTFOLIO, JSON.stringify(newMap));
    saveSystemData();
    showToast(`Se copiaron ${count} proyecciones desde la semana previa.`);
  };

  // Save All Projections
  const handleSave = () => {
    saveSystemData();
    showToast('¡Proyecciones y datos de cartera guardados exitosamente!');
  };

  // Export to Excel
  const handleExportExcel = () => {
    const sheetData = [
      ...mayoristaTableData.map((r) => ({
        Zona: r.zona,
        Vendedor: r.vendedor,
        'Deuda Total ($)': r.deudaTotal,
        'Cartera Vencida ($)': r.carteraVencida,
        'Facturas Nro Vencidas': r.facturasVencidas,
        'Cartera a Recuperar ($)': r.carteraRecuperar,
        'Proyección Semanal ($)': r.proyeccionSemanal,
        'Cobro Real ($)': r.realUSD,
        '% Cumplimiento': `${r.pct}%`,
      })),
      {
        Zona: 'SUBTOTAL MAYORISTA',
        Vendedor: 'MAYORISTA',
        'Deuda Total ($)': mayoristaTotals.deudaTotal,
        'Cartera Vencida ($)': mayoristaTotals.carteraVencida,
        'Facturas Nro Vencidas': mayoristaTotals.facturasVencidas,
        'Cartera a Recuperar ($)': mayoristaTotals.carteraRecuperar,
        'Proyección Semanal ($)': mayoristaTotals.proyeccionSemanal,
        'Cobro Real ($)': mayoristaTotals.realUSD,
        '% Cumplimiento': '-',
      },
      ...tiendaTableData.map((r) => ({
        Zona: r.zona,
        Vendedor: r.vendedor,
        'Deuda Total ($)': r.deudaTotal,
        'Cartera Vencida ($)': r.carteraVencida,
        'Facturas Nro Vencidas': r.facturasVencidas,
        'Cartera a Recuperar ($)': r.carteraRecuperar,
        'Proyección Semanal ($)': r.proyeccionSemanal,
        'Cobro Real ($)': r.realUSD,
        '% Cumplimiento': `${r.pct}%`,
      })),
      {
        Zona: 'SUBTOTAL TIENDAS',
        Vendedor: 'FV',
        'Deuda Total ($)': tiendasTotals.deudaTotal,
        'Cartera Vencida ($)': tiendasTotals.carteraVencida,
        'Facturas Nro Vencidas': tiendasTotals.facturasVencidas,
        'Cartera a Recuperar ($)': tiendasTotals.carteraRecuperar,
        'Proyección Semanal ($)': tiendasTotals.proyeccionSemanal,
        'Cobro Real ($)': tiendasTotals.realUSD,
        '% Cumplimiento': '-',
      },
      {
        Zona: 'TOTALES GENERALES',
        Vendedor: 'TODOS',
        'Deuda Total ($)': grandTotals.deudaTotal,
        'Cartera Vencida ($)': grandTotals.carteraVencida,
        'Facturas Nro Vencidas': grandTotals.facturasVencidas,
        'Cartera a Recuperar ($)': grandTotals.carteraRecuperar,
        'Proyección Semanal ($)': grandTotals.proyeccionSemanal,
        'Cobro Real ($)': grandTotals.realUSD,
        '% Cumplimiento': `${grandTotals.pct}%`,
      },
    ];

    exportToExcel(`Reporte_Consolidado_Cartera_Proyeccion_${currentCycle.weekKey}.xlsx`, [
      { sheetName: 'Consolidado Cartera', data: sheetData },
    ]);
    showToast('Reporte exportado a Excel.');
  };

  // Vendor color badges mapping matching reference spreadsheet
  const vendorColorStyle = (vendedor: Vendedor) => {
    const vUpper = String(vendedor).toUpperCase();
    if (vUpper.includes('KEVIN')) {
      return 'bg-sky-200 text-slate-900 border-sky-400 font-extrabold';
    }
    if (vUpper.includes('VALLEZ')) {
      return 'bg-emerald-200 text-slate-900 border-emerald-400 font-extrabold';
    }
    if (vUpper.includes('GREGORI') || vUpper.includes('GREGORY')) {
      return 'bg-cyan-200 text-slate-900 border-cyan-400 font-extrabold';
    }
    if (vUpper.includes('ALEJANDRO')) {
      return 'bg-purple-200 text-slate-900 border-purple-400 font-extrabold';
    }
    if (vUpper.includes('RAMIREZ')) {
      return 'bg-amber-200 text-slate-900 border-amber-400 font-extrabold';
    }
    if (vUpper.includes('YOEL')) {
      return 'bg-yellow-200 text-slate-900 border-yellow-400 font-extrabold';
    }
    return 'bg-slate-200 text-slate-900 border-slate-400 font-extrabold';
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center space-x-3 text-xs font-medium animate-bounce border border-slate-700">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-gradient-to-r from-red-900 via-rose-900 to-slate-900 text-white rounded-2xl p-6 shadow-md border border-red-700/50 relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-red-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div className="space-y-1">
            <div className="flex items-center space-x-2">
              <span className="bg-red-500/30 text-red-200 text-[10px] font-black px-2.5 py-0.5 rounded-full border border-red-400/30 uppercase tracking-widest flex items-center gap-1">
                <Target className="w-3 h-3 text-red-300" /> REPORTE CONSOLIDADO DE CARTERA POR ZONA
              </span>
              <span className="bg-emerald-500/20 text-emerald-300 text-[10px] font-black px-2 py-0.5 rounded-full border border-emerald-400/30">
                Fórmula: Proyección = Vencida + Recuperar
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Proyección Semanal y Control de Cartera
            </h1>
            <p className="text-xs text-rose-100 max-w-2xl font-medium">
              Gestión estratégica del Departamento de Cobranzas. Ingrese o ajuste la <strong>Cartera Vencida</strong> y <strong>Cartera a Recuperar</strong> para calcular automáticamente la <strong>Proyección Semanal</strong>.
            </p>
          </div>

          {/* Week Selector Dropdown */}
          <div className="bg-black/30 backdrop-blur-md p-3.5 rounded-xl border border-white/20 flex flex-col sm:flex-row items-center gap-3 shrink-0">
            <Calendar className="w-5 h-5 text-rose-300 shrink-0 hidden sm:block" />
            <div className="text-left w-full sm:w-auto">
              <label className="block text-[10px] font-bold text-rose-200 uppercase tracking-wider mb-1">
                Ciclo Semanal
              </label>
              <select
                value={selectedWeekKey}
                onChange={(e) => setSelectedWeekKey(e.target.value)}
                className="bg-slate-900 text-white text-xs font-bold px-3 py-1.5 rounded-lg border border-red-400/40 focus:outline-none focus:ring-2 focus:ring-red-400 cursor-pointer w-full"
              >
                {availableWeeks.map((w) => (
                  <option key={w.weekKey} value={w.weekKey}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Global Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <span className="text-[10px] font-extrabold text-slate-500 uppercase">Deuda Total</span>
          <div className="text-lg font-black text-slate-900 font-mono mt-0.5">
            {formatCurrencyUSD(grandTotals.deudaTotal)}
          </div>
          <span className="text-[9px] text-slate-400 font-medium">Cartera total registrada</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <span className="text-[10px] font-extrabold text-rose-600 uppercase">Cartera Vencida</span>
          <div className="text-lg font-black text-rose-700 font-mono mt-0.5">
            {formatCurrencyUSD(grandTotals.carteraVencida)}
          </div>
          <span className="text-[9px] text-slate-400 font-medium">{grandTotals.facturasVencidas} Facturas vencidas</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs">
          <span className="text-[10px] font-extrabold text-blue-600 uppercase">Cartera a Recuperar</span>
          <div className="text-lg font-black text-blue-700 font-mono mt-0.5">
            {formatCurrencyUSD(grandTotals.carteraRecuperar)}
          </div>
          <span className="text-[9px] text-slate-400 font-medium">Gestión corriente estimada</span>
        </div>

        <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 shadow-xs">
          <span className="text-[10px] font-extrabold text-red-900 uppercase">Proyección Semanal</span>
          <div className="text-lg font-black text-red-700 font-mono mt-0.5">
            {formatCurrencyUSD(grandTotals.proyeccionSemanal)}
          </div>
          <span className="text-[9px] text-red-600 font-bold">Meta estimada a ingresar</span>
        </div>

        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-extrabold text-emerald-900 uppercase">Cobro Real / %</span>
            <span className="text-[10px] font-black text-emerald-800 bg-emerald-200 px-1.5 rounded">
              {grandTotals.pct}%
            </span>
          </div>
          <div className="text-lg font-black text-emerald-700 font-mono mt-0.5">
            {formatCurrencyUSD(grandTotals.realUSD)}
          </div>
          <div className="w-full bg-emerald-200/60 rounded-full h-1.5 mt-1 overflow-hidden">
            <div
              className="bg-emerald-600 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(grandTotals.pct, 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Quick Action Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center space-x-2">
          <Sparkles className="w-4 h-4 text-red-600 shrink-0" />
          <span className="font-bold text-slate-800">Acciones de Plantilla y Cálculo:</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleAutoCalculateAll}
            className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-800 font-bold flex items-center space-x-1.5 transition-colors border border-red-200 cursor-pointer"
            title="Calcular Proyección = Cartera Vencida + Cartera a Recuperar"
          >
            <Calculator className="w-3.5 h-3.5 text-red-600" />
            <span>Recalcular (Vencida + Recuperar)</span>
          </button>

          <button
            onClick={handleResetToDefaults}
            className="px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold flex items-center space-x-1.5 transition-colors border border-amber-200 cursor-pointer"
            title="Cargar los valores exactos del Reporte oficial de referencia"
          >
            <RefreshCw className="w-3.5 h-3.5 text-amber-600" />
            <span>Cargar Datos Referencia Oficial</span>
          </button>

          <button
            onClick={handleCopyFromPreviousWeek}
            className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center space-x-1.5 transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-slate-500" />
            <span>Copiar de Semana Anterior</span>
          </button>

          <button
            onClick={handleExportExcel}
            className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold flex items-center space-x-1.5 transition-colors border border-emerald-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-700" />
            <span>Exportar Excel</span>
          </button>

          <button
            onClick={handleSave}
            className="px-4 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 text-white font-bold flex items-center space-x-1.5 shadow-sm transition-all cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Guardar Cambios</span>
          </button>
        </div>
      </div>

      {/* OFFICIAL REFERENCE REPORTE CONSOLIDADO TABLE */}
      <div className="bg-white border-2 border-red-600 rounded-xl shadow-md overflow-hidden">
        {/* Table Title Banner */}
        <div className="bg-red-600 text-white px-5 py-3 text-center border-b border-red-700">
          <h2 className="text-base sm:text-lg font-black uppercase tracking-wider">
            REPORTE CONSOLIDADO DE CARTERA POR ZONA
          </h2>
          <p className="text-xs font-bold uppercase tracking-widest text-red-100 mt-0.5">
            DEPARTAMENTO DE COBRANZAS — SEMANA: {currentCycle.label}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              {/* Table Column Headers (Matching exact red style from image) */}
              <tr className="bg-red-600 text-white font-black uppercase tracking-wider text-[11px] text-center divide-x divide-red-500">
                <th className="py-2.5 px-3 w-40">ZONA</th>
                <th className="py-2.5 px-3 w-36">VENDEDOR</th>
                <th className="py-2.5 px-3">DEUDA TOTAL</th>
                <th className="py-2.5 px-3">CARTERA VENCIDA</th>
                <th className="py-2.5 px-3 w-28">FACTURAS NRO VENCIDAS</th>
                <th className="py-2.5 px-3">CARTERA A RECUPERAR</th>
                <th className="py-2.5 px-3 bg-red-700">PROYECCION SEMANAL</th>
                <th className="py-2.5 px-3 bg-slate-800 text-emerald-300">COBRO REAL</th>
                <th className="py-2.5 px-3 bg-slate-900 text-white w-24">% CUMPL.</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 bg-white font-mono text-slate-800">
              {/* CANAL MAYORISTA ROWS */}
              {mayoristaTableData.map((row) => (
                <tr key={row.projKey} className="hover:bg-slate-50 transition-colors divide-x divide-slate-200">
                  {/* ZONA (Light blue background) */}
                  <td className="py-2 px-3 font-sans font-black text-slate-900 bg-sky-100/70 uppercase">
                    {row.zona}
                  </td>

                  {/* VENDEDOR (Color coded per vendor) */}
                  <td className={`py-2 px-3 font-sans text-center uppercase ${vendorColorStyle(row.vendedor)}`}>
                    {row.vendedor}
                  </td>

                  {/* DEUDA TOTAL */}
                  <td className="py-1.5 px-2 text-right">
                    <input
                      type="number"
                      step="0.01"
                      value={row.deudaTotal || ''}
                      onChange={(e) => updatePortfolioRow(row.projKey, 'deudaTotal', parseFloat(e.target.value) || 0)}
                      className="w-full text-right font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 focus:bg-white focus:ring-1 focus:ring-red-500"
                    />
                  </td>

                  {/* CARTERA VENCIDA */}
                  <td className="py-1.5 px-2 text-right">
                    <input
                      type="number"
                      step="0.01"
                      value={row.carteraVencida || ''}
                      onChange={(e) => updatePortfolioRow(row.projKey, 'carteraVencida', parseFloat(e.target.value) || 0)}
                      className="w-full text-right font-bold text-rose-800 bg-rose-50/50 border border-rose-200 rounded px-1.5 py-0.5 focus:bg-white focus:ring-1 focus:ring-red-500"
                    />
                  </td>

                  {/* FACTURAS NRO VENCIDAS */}
                  <td className="py-1.5 px-2 text-center">
                    <input
                      type="number"
                      step="1"
                      value={row.facturasVencidas || ''}
                      onChange={(e) => updatePortfolioRow(row.projKey, 'facturasVencidas', parseInt(e.target.value) || 0)}
                      className="w-16 text-center font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded px-1 py-0.5 focus:bg-white focus:ring-1 focus:ring-red-500"
                    />
                  </td>

                  {/* CARTERA A RECUPERAR */}
                  <td className="py-1.5 px-2 text-right">
                    <input
                      type="number"
                      step="0.01"
                      value={row.carteraRecuperar || ''}
                      onChange={(e) => updatePortfolioRow(row.projKey, 'carteraRecuperar', parseFloat(e.target.value) || 0)}
                      className="w-full text-right font-bold text-blue-800 bg-blue-50/50 border border-blue-200 rounded px-1.5 py-0.5 focus:bg-white focus:ring-1 focus:ring-red-500"
                    />
                  </td>

                  {/* PROYECCION SEMANAL */}
                  <td className="py-1.5 px-2 text-right bg-red-50/40">
                    <input
                      type="number"
                      step="0.01"
                      value={row.proyeccionSemanal || ''}
                      onChange={(e) => updatePortfolioRow(row.projKey, 'proyeccionSemanal', parseFloat(e.target.value) || 0, false)}
                      className="w-full text-right font-black text-red-900 bg-white border border-red-300 rounded px-1.5 py-0.5 focus:ring-2 focus:ring-red-500"
                    />
                  </td>

                  {/* COBRO REAL (Actual collection) */}
                  <td className="py-2 px-3 text-right font-black text-emerald-700 bg-emerald-50/30">
                    {formatCurrencyUSD(row.realUSD)}
                  </td>

                  {/* % CUMPLIMIENTO */}
                  <td className="py-2 px-3 text-center font-bold font-sans">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded ${
                        row.pct >= 100
                          ? 'bg-emerald-100 text-emerald-800 font-extrabold'
                          : row.pct >= 70
                          ? 'bg-amber-100 text-amber-800 font-extrabold'
                          : 'bg-rose-100 text-rose-800 font-extrabold'
                      }`}
                    >
                      {row.pct}%
                    </span>
                  </td>
                </tr>
              ))}

              {/* SUBTOTAL MAYORISTA ROW (Red row, bold white text) */}
              <tr className="bg-red-600 text-white font-black text-center divide-x divide-red-500 uppercase">
                <td colSpan={2} className="py-2.5 px-3 text-right font-black tracking-wider text-xs">
                  TOTALES MAYORISTA
                </td>
                <td className="py-2.5 px-2 text-right">{formatCurrencyUSD(mayoristaTotals.deudaTotal)}</td>
                <td className="py-2.5 px-2 text-right">{formatCurrencyUSD(mayoristaTotals.carteraVencida)}</td>
                <td className="py-2.5 px-2 text-center">{mayoristaTotals.facturasVencidas.toFixed(2)}</td>
                <td className="py-2.5 px-2 text-right">{formatCurrencyUSD(mayoristaTotals.carteraRecuperar)}</td>
                <td className="py-2.5 px-2 text-right text-amber-200">{formatCurrencyUSD(mayoristaTotals.proyeccionSemanal)}</td>
                <td className="py-2.5 px-2 text-right text-emerald-300 bg-slate-900">{formatCurrencyUSD(mayoristaTotals.realUSD)}</td>
                <td className="py-2.5 px-2 text-center bg-slate-950 text-white font-sans text-[11px]">
                  {mayoristaTotals.proyeccionSemanal > 0
                    ? `${round2((mayoristaTotals.realUSD / mayoristaTotals.proyeccionSemanal) * 100)}%`
                    : '0%'}
                </td>
              </tr>

              {/* CANAL TIENDAS ROWS */}
              {tiendaTableData.map((row) => (
                <tr key={row.projKey} className="hover:bg-slate-50 transition-colors divide-x divide-slate-200">
                  {/* ZONA (Dark green / Blue style for Tiendas) */}
                  <td className="py-2 px-3 font-sans font-black text-white bg-slate-800 uppercase">
                    {row.zona}
                  </td>

                  {/* VENDEDOR FV */}
                  <td className="py-2 px-3 font-sans text-center font-extrabold text-white bg-slate-900 uppercase">
                    FV
                  </td>

                  {/* DEUDA TOTAL */}
                  <td className="py-1.5 px-2 text-right">
                    <input
                      type="number"
                      step="0.01"
                      value={row.deudaTotal || ''}
                      onChange={(e) => updatePortfolioRow(row.projKey, 'deudaTotal', parseFloat(e.target.value) || 0)}
                      className="w-full text-right font-bold text-slate-900 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 focus:bg-white focus:ring-1 focus:ring-red-500"
                    />
                  </td>

                  {/* CARTERA VENCIDA */}
                  <td className="py-1.5 px-2 text-right">
                    <input
                      type="number"
                      step="0.01"
                      value={row.carteraVencida || ''}
                      onChange={(e) => updatePortfolioRow(row.projKey, 'carteraVencida', parseFloat(e.target.value) || 0)}
                      className="w-full text-right font-bold text-rose-800 bg-rose-50/50 border border-rose-200 rounded px-1.5 py-0.5 focus:bg-white focus:ring-1 focus:ring-red-500"
                    />
                  </td>

                  {/* FACTURAS NRO VENCIDAS */}
                  <td className="py-1.5 px-2 text-center">
                    <input
                      type="number"
                      step="1"
                      value={row.facturasVencidas || ''}
                      onChange={(e) => updatePortfolioRow(row.projKey, 'facturasVencidas', parseInt(e.target.value) || 0)}
                      className="w-16 text-center font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded px-1 py-0.5 focus:bg-white focus:ring-1 focus:ring-red-500"
                    />
                  </td>

                  {/* CARTERA A RECUPERAR */}
                  <td className="py-1.5 px-2 text-right">
                    <input
                      type="number"
                      step="0.01"
                      value={row.carteraRecuperar || ''}
                      onChange={(e) => updatePortfolioRow(row.projKey, 'carteraRecuperar', parseFloat(e.target.value) || 0)}
                      className="w-full text-right font-bold text-blue-800 bg-blue-50/50 border border-blue-200 rounded px-1.5 py-0.5 focus:bg-white focus:ring-1 focus:ring-red-500"
                    />
                  </td>

                  {/* PROYECCION SEMANAL */}
                  <td className="py-1.5 px-2 text-right bg-red-50/40">
                    <input
                      type="number"
                      step="0.01"
                      value={row.proyeccionSemanal || ''}
                      onChange={(e) => updatePortfolioRow(row.projKey, 'proyeccionSemanal', parseFloat(e.target.value) || 0, false)}
                      className="w-full text-right font-black text-red-900 bg-white border border-red-300 rounded px-1.5 py-0.5 focus:ring-2 focus:ring-red-500"
                    />
                  </td>

                  {/* COBRO REAL */}
                  <td className="py-2 px-3 text-right font-black text-emerald-700 bg-emerald-50/30">
                    {formatCurrencyUSD(row.realUSD)}
                  </td>

                  {/* % CUMPLIMIENTO */}
                  <td className="py-2 px-3 text-center font-bold font-sans">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded ${
                        row.pct >= 100
                          ? 'bg-emerald-100 text-emerald-800 font-extrabold'
                          : row.pct >= 70
                          ? 'bg-amber-100 text-amber-800 font-extrabold'
                          : 'bg-rose-100 text-rose-800 font-extrabold'
                      }`}
                    >
                      {row.pct}%
                    </span>
                  </td>
                </tr>
              ))}

              {/* SUBTOTAL TIENDAS ROW (Red row) */}
              <tr className="bg-red-600 text-white font-black text-center divide-x divide-red-500 uppercase">
                <td colSpan={2} className="py-2.5 px-3 text-right font-black tracking-wider text-xs">
                  TOTALES TIENDAS
                </td>
                <td className="py-2.5 px-2 text-right">{formatCurrencyUSD(tiendasTotals.deudaTotal)}</td>
                <td className="py-2.5 px-2 text-right">{formatCurrencyUSD(tiendasTotals.carteraVencida)}</td>
                <td className="py-2.5 px-2 text-center">{tiendasTotals.facturasVencidas.toFixed(2)}</td>
                <td className="py-2.5 px-2 text-right">{formatCurrencyUSD(tiendasTotals.carteraRecuperar)}</td>
                <td className="py-2.5 px-2 text-right text-amber-200">{formatCurrencyUSD(tiendasTotals.proyeccionSemanal)}</td>
                <td className="py-2.5 px-2 text-right text-emerald-300 bg-slate-900">{formatCurrencyUSD(tiendasTotals.realUSD)}</td>
                <td className="py-2.5 px-2 text-center bg-slate-950 text-white font-sans text-[11px]">
                  {tiendasTotals.proyeccionSemanal > 0
                    ? `${round2((tiendasTotals.realUSD / tiendasTotals.proyeccionSemanal) * 100)}%`
                    : '0%'}
                </td>
              </tr>

              {/* GRAND TOTALS ROW (Bright Yellow row matching exact image style) */}
              <tr className="bg-yellow-300 text-black font-black text-center divide-x divide-yellow-400 uppercase text-xs">
                <td colSpan={2} className="py-3 px-3 text-right font-black tracking-wider text-slate-900">
                  TOTALES GENERALES
                </td>
                <td className="py-3 px-2 text-right text-slate-900">{formatCurrencyUSD(grandTotals.deudaTotal)}</td>
                <td className="py-3 px-2 text-right text-red-900">{formatCurrencyUSD(grandTotals.carteraVencida)}</td>
                <td className="py-3 px-2 text-center text-slate-900">{grandTotals.facturasVencidas.toFixed(2)}</td>
                <td className="py-3 px-2 text-right text-blue-900">{formatCurrencyUSD(grandTotals.carteraRecuperar)}</td>
                <td className="py-3 px-2 text-right text-red-950 bg-yellow-400 font-black">{formatCurrencyUSD(grandTotals.proyeccionSemanal)}</td>
                <td className="py-3 px-2 text-right text-emerald-950 bg-emerald-200">{formatCurrencyUSD(grandTotals.realUSD)}</td>
                <td className="py-3 px-2 text-center bg-black text-yellow-300 font-sans text-xs">
                  {grandTotals.pct}%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Footer Instructions */}
      <div className="bg-slate-900 text-slate-200 rounded-xl p-4 flex items-start space-x-3 text-xs border border-slate-800">
        <Info className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-bold text-white">Notas del Departamento de Cobranzas:</p>
          <p className="text-slate-300 leading-relaxed">
            1. <strong>Fórmula de Proyección:</strong> Por defecto, <code className="text-red-300">Proyección Semanal = Cartera Vencida + Cartera a Recuperar</code>. Si edita la Cartera Vencida o la Cartera a Recuperar, la proyección se actualizará automáticamente.<br />
            2. <strong>Edición Libre:</strong> También puede editar directamente la columna <strong className="text-red-300">PROYECCION SEMANAL</strong> con cualquier valor personalizado.<br />
            3. <strong>Sincronización Total:</strong> Los datos de Proyección Semanal ingresados aquí alimentan los Módulos de <strong>Consolidado Semanal</strong> y <strong>Dashboard Gerencial</strong>.
          </p>
        </div>
      </div>
    </div>
  );
};

