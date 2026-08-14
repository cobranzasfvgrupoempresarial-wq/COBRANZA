import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Vendedor, Zona, DailyRecord } from '../types';
import { VENDEDORES, VENDEDOR_ZONAS_MAP, normalizeVendorAndZone } from '../lib/constants';
import {
  getWeekCycleForDate,
  getDaysForWeekCycle,
  getDayIndexInSaturdayCycle,
  formatCurrencyUSD,
  formatCurrencyBs,
  exportToExcel,
  exportToPDF,
  round2,
} from '../lib/utils';
import {
  Calendar,
  FileSpreadsheet,
  FileText,
  MapPin,
  CheckCircle,
  XCircle,
  Target,
  Edit3,
  BarChart3,
  TrendingUp,
  Store,
  Maximize2,
  X,
  Building2,
  PieChart,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LabelList,
  Legend,
} from 'recharts';

export const WeeklyConsolidatedModule: React.FC = () => {
  const {
    records,
    routeStatuses,
    setRouteVisitedStatus,
    isRouteVisited,
    getWeeklyProjection,
    setWeeklyProjection,
    isReadOnly,
    getRateForDate,
    vendedores: appVendedores,
    vendedorZonasMap: appVendedorZonasMap,
  } = useApp();

  const vendedoresList = appVendedores && appVendedores.length > 0 ? appVendedores : VENDEDORES;
  const vendedorZonasMap = appVendedorZonasMap || VENDEDOR_ZONAS_MAP;

  // Selected Date to determine the Sábado-Viernes cycle
  const [selectedWeekDate, setSelectedWeekDate] = useState<string>('2026-08-01');
  const [activeChartTab, setActiveChartTab] = useState<'ALL' | 'VISITED' | 'UNVISITED' | 'TIENDAS'>('ALL');
  const [fullscreenChart, setFullscreenChart] = useState<'VISITED' | 'UNVISITED' | 'TIENDAS' | null>(null);

  const weekCycle = useMemo(() => {
    return getWeekCycleForDate(selectedWeekDate);
  }, [selectedWeekDate]);

  const weekDays = useMemo(() => {
    return getDaysForWeekCycle(weekCycle.startStr);
  }, [weekCycle.startStr]);

  // Average exchange rate for the week
  const weekAvgRate = useMemo(() => {
    const rates = weekDays.map((d) => getRateForDate(d));
    const sum = rates.reduce((acc, r) => acc + r, 0);
    return round2(sum / rates.length);
  }, [weekDays, getRateForDate]);

  // Filter records that fall in this Saturday-Friday week and attach normalized vendor & zone
  const normalizedWeekRecords = useMemo(() => {
    const rawRecs = records.filter((r) => r.fecha >= weekCycle.startStr && r.fecha <= weekCycle.endStr);
    return rawRecs.map((r) => {
      const norm = normalizeVendorAndZone(r.vendedor, r.zona, vendedorZonasMap);
      return {
        ...r,
        normVendedor: norm.vendedor,
        normZona: norm.zona,
      };
    });
  }, [records, weekCycle.startStr, weekCycle.endStr, vendedorZonasMap]);

  // Build Commercial Routes Table Data with Robust Matching
  const vendorRows = useMemo(() => {
    const result: Array<{
      vendedor: Vendedor;
      zona: Zona;
      visited: boolean;
      daysUSD: number[]; // 7 days: Sáb, Dom, Lun, Mar, Mié, Jue, Vie
      totalZoneUSD: number;
      projectionUSD: number;
      brechaUSD: number;
      isFVTienda?: boolean;
    }> = [];

    // 1. Process Wholesale Routes (Canal Mayorista)
    vendedoresList.forEach((vendedor) => {
      if (vendedor === 'FV') return; // Handled separately for Tiendas

      const definedZonas = vendedorZonasMap[vendedor] || [];
      
      // Auto-discover any additional zones present in normalized records for this vendor
      const extraZonasInRecords = normalizedWeekRecords
        .filter((r) => r.normVendedor?.toLowerCase() === vendedor.toLowerCase() && r.normVendedor !== 'FV')
        .map((r) => r.normZona)
        .filter((z): z is string => !!z && !definedZonas.some((dz) => dz.toLowerCase().trim() === z.toLowerCase()));

      const uniqueZonas = Array.from(new Set([...definedZonas, ...extraZonasInRecords]));

      uniqueZonas.forEach((zonaName) => {
        const daysUSD = [0, 0, 0, 0, 0, 0, 0];

        // Flexible normalized and trimmed matching
        const recs = normalizedWeekRecords.filter((r) => {
          // 1. Match normalized vendor & zone
          const normMatch =
            r.normVendedor.toLowerCase() === vendedor.toLowerCase() &&
            r.normZona.toLowerCase() === zonaName.toLowerCase();

          // 2. Direct string match
          const directVendMatch = (r.vendedor || '').trim().toLowerCase() === vendedor.toLowerCase();
          const directZonaMatch = (r.zona || '').trim().toLowerCase() === zonaName.toLowerCase();

          return normMatch || (directVendMatch && directZonaMatch);
        });

        recs.forEach((r) => {
          const dayIdx = getDayIndexInSaturdayCycle(r.fecha);
          if (dayIdx >= 0 && dayIdx < 7) {
            daysUSD[dayIdx] += r.montoUSD || 0;
          }
        });

        const totalZoneUSD = round2(daysUSD.reduce((acc, d) => acc + d, 0));
        const projKey = `${vendedor}_${zonaName}`;
        const projectionUSD = getWeeklyProjection(weekCycle.weekKey, projKey);
        const brechaUSD = round2(totalZoneUSD - projectionUSD);
        const visited = isRouteVisited(weekCycle.weekKey, vendedor, zonaName as Zona);

        result.push({
          vendedor,
          zona: zonaName as Zona,
          visited,
          daysUSD: daysUSD.map(round2),
          totalZoneUSD,
          projectionUSD,
          brechaUSD,
          isFVTienda: false,
        });
      });
    });

    // 2. Process Business Units / Tiendas under FV (BODEGON, FARMACIA, ESPIGA)
    const tiendasList: Array<{ name: 'BODEGON' | 'FARMACIA' | 'ESPIGA' }> = [
      { name: 'BODEGON' },
      { name: 'FARMACIA' },
      { name: 'ESPIGA' },
    ];

    tiendasList.forEach((item) => {
      const daysUSD = [0, 0, 0, 0, 0, 0, 0];

      const recs = normalizedWeekRecords.filter((r) => {
        const rVend = (r.vendedor || '').trim().toUpperCase();
        const rTienda = (r.tienda || '').trim().toUpperCase();
        const rZona = (r.zona || '').trim().toUpperCase();
        const rCliente = (r.cliente || '').trim().toUpperCase();

        const isFV = rVend === 'FV' || rZona === 'FV' || r.normVendedor === 'FV';
        const matchesTienda =
          rTienda.includes(item.name) ||
          rZona.includes(item.name) ||
          rCliente.includes(item.name);

        const isUntaggedFVDefault =
          isFV &&
          item.name === 'BODEGON' &&
          !rTienda.includes('FARMACIA') &&
          !rTienda.includes('ESPIGA') &&
          !rZona.includes('FARMACIA') &&
          !rZona.includes('ESPIGA');

        return matchesTienda || isUntaggedFVDefault;
      });

      recs.forEach((r) => {
        const dayIdx = getDayIndexInSaturdayCycle(r.fecha);
        if (dayIdx >= 0 && dayIdx < 7) {
          daysUSD[dayIdx] += r.montoUSD || 0;
        }
      });

      const totalZoneUSD = round2(daysUSD.reduce((acc, d) => acc + d, 0));
      const projKey = `FV_${item.name}`;
      const projectionUSD = getWeeklyProjection(weekCycle.weekKey, projKey);
      const brechaUSD = round2(totalZoneUSD - projectionUSD);
      const visited = isRouteVisited(weekCycle.weekKey, 'FV', item.name as unknown as Zona);

      result.push({
        vendedor: 'FV',
        zona: item.name as unknown as Zona,
        visited,
        daysUSD: daysUSD.map(round2),
        totalZoneUSD,
        projectionUSD,
        brechaUSD,
        isFVTienda: true,
      });
    });

    return result;
  }, [normalizedWeekRecords, vendedoresList, vendedorZonasMap, weekCycle.weekKey, isRouteVisited, getWeeklyProjection]);

  // Calculate Vendor Subtotals
  const vendorSubtotals = useMemo(() => {
    const map: Record<
      string,
      { totalUSD: number; projectionUSD: number; brechaUSD: number }
    > = {};

    vendorRows.forEach((row) => {
      const vKey = row.vendedor;
      if (!map[vKey]) {
        map[vKey] = { totalUSD: 0, projectionUSD: 0, brechaUSD: 0 };
      }
      map[vKey].totalUSD += row.totalZoneUSD;
      map[vKey].projectionUSD += row.projectionUSD;
      map[vKey].brechaUSD += row.brechaUSD;
    });

    return map;
  }, [vendorRows]);

  // Calculate Mayorista (Wholesale Routes) vs Tiendas (FV) Subtotals
  const mayoristaRows = useMemo(() => vendorRows.filter((r) => !r.isFVTienda), [vendorRows]);
  const tiendaRows = useMemo(() => vendorRows.filter((r) => r.isFVTienda), [vendorRows]);

  const mayoristaTotalUSD = useMemo(
    () => round2(mayoristaRows.reduce((acc, r) => acc + r.totalZoneUSD, 0)),
    [mayoristaRows]
  );
  const mayoristaProjectionUSD = useMemo(
    () => round2(mayoristaRows.reduce((acc, r) => acc + r.projectionUSD, 0)),
    [mayoristaRows]
  );
  const mayoristaBrechaUSD = useMemo(
    () => round2(mayoristaTotalUSD - mayoristaProjectionUSD),
    [mayoristaTotalUSD, mayoristaProjectionUSD]
  );
  const mayoristaCumplimientoPct = useMemo(
    () => (mayoristaProjectionUSD > 0 ? round2((mayoristaTotalUSD / mayoristaProjectionUSD) * 100) : 0),
    [mayoristaTotalUSD, mayoristaProjectionUSD]
  );

  const mayoristaVisitedCount = useMemo(
    () => mayoristaRows.filter((r) => r.visited).length,
    [mayoristaRows]
  );
  const mayoristaTotalRoutesCount = useMemo(() => mayoristaRows.length, [mayoristaRows]);
  const mayoristaCoberturaPct = useMemo(
    () => (mayoristaTotalRoutesCount > 0 ? round2((mayoristaVisitedCount / mayoristaTotalRoutesCount) * 100) : 0),
    [mayoristaVisitedCount, mayoristaTotalRoutesCount]
  );

  const tiendasTotalUSD = useMemo(
    () => round2(tiendaRows.reduce((acc, r) => acc + r.totalZoneUSD, 0)),
    [tiendaRows]
  );
  const tiendasProjectionUSD = useMemo(
    () => round2(tiendaRows.reduce((acc, r) => acc + r.projectionUSD, 0)),
    [tiendaRows]
  );

  // Grand Totals
  const grandTotalUSD = useMemo(() => {
    return round2(vendorRows.reduce((acc, r) => acc + r.totalZoneUSD, 0));
  }, [vendorRows]);

  const grandProjectionUSD = useMemo(() => {
    return round2(vendorRows.reduce((acc, r) => acc + r.projectionUSD, 0));
  }, [vendorRows]);

  const grandBrechaUSD = useMemo(() => {
    return round2(grandTotalUSD - grandProjectionUSD);
  }, [grandTotalUSD, grandProjectionUSD]);

  // Chart Data 1: Canal Mayorista - RUTAS VISITADAS (Clean route-only X axis label)
  const visitedChartData = useMemo(() => {
    return mayoristaRows
      .filter((r) => r.visited)
      .map((r) => ({
        name: r.zona,
        fullName: `${r.vendedor} - ${r.zona}`,
        'Real ($)': r.totalZoneUSD,
        'Proyección ($)': r.projectionUSD,
      }));
  }, [mayoristaRows]);

  // Chart Data 2: Canal Mayorista - RUTAS NO VISITADAS (Clean route-only X axis label)
  const unvisitedChartData = useMemo(() => {
    return mayoristaRows
      .filter((r) => !r.visited)
      .map((r) => ({
        name: r.zona,
        fullName: `${r.vendedor} - ${r.zona}`,
        'Real ($)': r.totalZoneUSD,
        'Proyección ($)': r.projectionUSD,
      }));
  }, [mayoristaRows]);

  // Chart Data 3: Comparativa de TIENDAS / FV
  const tiendasChartData = useMemo(() => {
    return tiendaRows.map((r) => ({
      name: `FV ${r.zona}`,
      'Real ($)': r.totalZoneUSD,
      'Proyección ($)': r.projectionUSD,
    }));
  }, [tiendaRows]);

  // Export Excel
  const handleExportExcel = () => {
    const data = vendorRows.map((r) => ({
      Vendedor: r.vendedor,
      'Zona / Tienda': r.zona,
      'Estatus Ruta': r.visited ? 'VISITADA' : 'NO VISITADA',
      Sábado: r.daysUSD[0],
      Domingo: r.daysUSD[1],
      Lunes: r.daysUSD[2],
      Martes: r.daysUSD[3],
      Miércoles: r.daysUSD[4],
      Jueves: r.daysUSD[5],
      Viernes: r.daysUSD[6],
      'Total Zona ($)': r.totalZoneUSD,
      'Total Zona (Bs)': round2(r.totalZoneUSD * weekAvgRate),
      'Proyección ($)': r.projectionUSD,
      'Brecha ($)': r.brechaUSD,
    }));

    exportToExcel(`Consolidado_Semanal_${weekCycle.weekKey}.xlsx`, [
      { sheetName: 'Matriz Semanal Sáb-Vie', data },
    ]);
  };

  // Export PDF
  const handleExportPDF = () => {
    const headers = [
      'VENDEDOR',
      'ZONA / CANAL',
      'ESTATUS',
      'SÁB',
      'DOM',
      'LUN',
      'MAR',
      'MIÉ',
      'JUE',
      'VIE',
      'TOTAL ($)',
      'PROY ($)',
      'BRECHA ($)',
    ];

    const rows = vendorRows.map((r) => [
      r.vendedor,
      r.zona,
      r.visited ? 'VISITADA' : 'NO VISITADA',
      `$${r.daysUSD[0]}`,
      `$${r.daysUSD[1]}`,
      `$${r.daysUSD[2]}`,
      `$${r.daysUSD[3]}`,
      `$${r.daysUSD[4]}`,
      `$${r.daysUSD[5]}`,
      `$${r.daysUSD[6]}`,
      formatCurrencyUSD(r.totalZoneUSD),
      formatCurrencyUSD(r.projectionUSD),
      formatCurrencyUSD(r.brechaUSD),
    ]);

    exportToPDF(
      'CONSOLIDADO SEMANAL Y MATRIZ DE PROYECCIÓN POR ZONA (SÁBADO A VIERNES)',
      `${weekCycle.label} | Tasa Promedio Semanal: Bs. ${weekAvgRate.toFixed(2)} | Total Recaudado: ${formatCurrencyUSD(grandTotalUSD)}`,
      headers,
      rows,
      `Consolidado_Semanal_${weekCycle.weekKey}.pdf`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Calendar className="w-6 h-6 text-indigo-600" />
            <h2 className="text-xl font-extrabold text-slate-900">
              Consolidado Semanal y Matriz de Proyección por Zona
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            Agrupación operacional automática ciclo **SÁBADO A VIERNES** | Canal Mayorista vs Tiendas
          </p>
        </div>

        <div className="flex items-center space-x-2.5">
          <div className="flex items-center space-x-2 bg-slate-50 border border-slate-300 px-3 py-1.5 rounded-lg text-xs">
            <Calendar className="w-4 h-4 text-indigo-600" />
            <span className="text-slate-600 font-medium">Semana:</span>
            <input
              type="date"
              value={selectedWeekDate}
              onChange={(e) => setSelectedWeekDate(e.target.value)}
              className="bg-transparent text-slate-900 font-mono focus:outline-none text-xs"
            />
          </div>

          <button
            onClick={handleExportExcel}
            className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Excel</span>
          </button>

          <button
            onClick={handleExportPDF}
            className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <FileText className="w-4 h-4 text-rose-600" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Top 4 KPI Summary Cards (Matching Reference Layout) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: RECAUDACIÓN GLOBAL (RUTAS MAYORISTA) */}
        <div className="bg-white border-l-4 border-l-blue-600 border-y border-r border-slate-200 rounded-xl p-4 shadow-xs hover:shadow-md transition-shadow">
          <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-1">
            RECAUDACIÓN GLOBAL (MAYORISTA)
          </p>
          <div className="flex items-baseline space-x-2">
            <span className="text-2xl font-black text-slate-900 font-mono">
              {formatCurrencyUSD(mayoristaTotalUSD)}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 font-mono mt-1">
            Bs. {formatCurrencyBs(mayoristaTotalUSD * weekAvgRate)}
          </p>
          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
            <span className="text-slate-500 font-medium">Canal FV / Tiendas:</span>
            <span className="font-bold text-purple-700 bg-purple-50 border border-purple-200 px-1.5 py-0.5 rounded font-mono">
              {formatCurrencyUSD(tiendasTotalUSD)}
            </span>
          </div>
        </div>

        {/* Card 2: PROYECCIÓN VS REAL (%) */}
        <div className="bg-white border-l-4 border-l-emerald-500 border-y border-r border-slate-200 rounded-xl p-4 shadow-xs hover:shadow-md transition-shadow">
          <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-1">
            PROYECCIÓN VS REAL (%)
          </p>
          <div className="flex items-baseline space-x-2">
            <span className="text-2xl font-black text-emerald-600 font-mono">
              {mayoristaCumplimientoPct}%
            </span>
          </div>
          <p className="text-[11px] text-slate-500 font-mono mt-1 truncate">
            Real: {formatCurrencyUSD(mayoristaTotalUSD)} / Proy: {formatCurrencyUSD(mayoristaProjectionUSD)}
          </p>
          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
            <span className="text-slate-500 font-medium">Cumplimiento de Meta</span>
            <span
              className={`font-bold px-1.5 py-0.5 rounded ${
                mayoristaCumplimientoPct >= 100
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-emerald-50 text-emerald-700'
              }`}
            >
              {mayoristaCumplimientoPct >= 100 ? 'Meta Superada' : 'En Ejecución'}
            </span>
          </div>
        </div>

        {/* Card 3: BRECHA SEMANAL */}
        <div className="bg-white border-l-4 border-l-purple-500 border-y border-r border-slate-200 rounded-xl p-4 shadow-xs hover:shadow-md transition-shadow">
          <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-1">
            BRECHA SEMANAL
          </p>
          <div className="flex items-baseline space-x-2">
            <span
              className={`text-2xl font-black font-mono ${
                mayoristaBrechaUSD >= 0 ? 'text-emerald-600' : 'text-purple-600'
              }`}
            >
              {formatCurrencyUSD(mayoristaBrechaUSD)}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1">
            {mayoristaBrechaUSD >= 0 ? 'Superávit sobre meta semanal' : 'Monto faltante para alcanzar meta'}
          </p>
          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
            <span className="text-slate-500 font-medium">Brecha Tiendas:</span>
            <span className="font-bold text-slate-700 font-mono">
              {formatCurrencyUSD(tiendasTotalUSD - tiendasProjectionUSD)}
            </span>
          </div>
        </div>

        {/* Card 4: COBERTURA DE RUTAS */}
        <div className="bg-white border-l-4 border-l-orange-500 border-y border-r border-slate-200 rounded-xl p-4 shadow-xs hover:shadow-md transition-shadow">
          <p className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider mb-1">
            COBERTURA DE RUTAS
          </p>
          <div className="flex items-baseline space-x-2">
            <span className="text-2xl font-black text-orange-500 font-mono">
              {mayoristaCoberturaPct}%
            </span>
          </div>
          <p className="text-[11px] text-slate-500 font-medium mt-1">
            {mayoristaVisitedCount} de {mayoristaTotalRoutesCount} Rutas Visitadas
          </p>
          <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px]">
            <span className="text-slate-500 font-medium">No Visitadas:</span>
            <span className="font-bold text-rose-600 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-200">
              {mayoristaTotalRoutesCount - mayoristaVisitedCount} Rutas
            </span>
          </div>
        </div>
      </div>

      {/* Main Charts Section (2-Column Grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* GRÁFICO 1: RUTAS VISITADAS */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col justify-between">
          <div className="text-center pb-3 border-b border-slate-100 relative">
            <h3 className="text-sm font-black text-slate-900 tracking-tight uppercase">
              GRÁFICO 1: Efectividad en RUTAS VISITADAS
            </h3>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Presencia física (Real vs Proyección)
            </p>
            <button
              onClick={() => setFullscreenChart('VISITED')}
              className="absolute right-0 top-0 text-slate-400 hover:text-indigo-600 p-1 rounded hover:bg-slate-50 cursor-pointer"
              title="Ampliar gráfico"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>

          <div className="h-64 w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={visitedChartData}
                margin={{ top: 20, right: 15, left: -15, bottom: 20 }}
                barGap={3}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="name"
                  stroke="#64748b"
                  fontSize={10}
                  fontWeight="bold"
                  interval={0}
                  tickLine={false}
                />
                <YAxis stroke="#64748b" fontSize={9} tickFormatter={(v) => `$${v}`} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#cbd5e1',
                    borderRadius: '10px',
                    fontSize: '11px',
                    boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                  }}
                  formatter={(val: any, name: any, item: any) => [
                    formatCurrencyUSD(val),
                    `${name} (${item.payload.fullName || ''})`,
                  ]}
                />
                <Legend
                  wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }}
                  iconType="circle"
                />
                <Bar dataKey="Real ($)" fill="#10b981" radius={[4, 4, 0, 0]}>
                  <LabelList
                    dataKey="Real ($)"
                    position="top"
                    fill="#047857"
                    fontSize={9}
                    fontWeight="bold"
                    formatter={(val: number) => (val > 0 ? `$${val}` : '')}
                  />
                </Bar>
                <Bar dataKey="Proyección ($)" fill="#94a3b8" radius={[4, 4, 0, 0]}>
                  <LabelList
                    dataKey="Proyección ($)"
                    position="top"
                    fill="#475569"
                    fontSize={9}
                    fontWeight="bold"
                    formatter={(val: number) => (val > 0 ? `$${val}` : '')}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* GRÁFICO 2: RUTAS NO VISITADAS */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col justify-between">
          <div className="text-center pb-3 border-b border-slate-100 relative">
            <h3 className="text-sm font-black text-slate-900 tracking-tight uppercase">
              GRÁFICO 2: Efectividad en RUTAS NO VISITADAS
            </h3>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Gestión Remota/Telefónica (Real vs Proyección)
            </p>
            <button
              onClick={() => setFullscreenChart('UNVISITED')}
              className="absolute right-0 top-0 text-slate-400 hover:text-indigo-600 p-1 rounded hover:bg-slate-50 cursor-pointer"
              title="Ampliar gráfico"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>

          <div className="h-64 w-full pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={unvisitedChartData}
                margin={{ top: 20, right: 15, left: -15, bottom: 20 }}
                barGap={3}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="name"
                  stroke="#64748b"
                  fontSize={10}
                  fontWeight="bold"
                  interval={0}
                  tickLine={false}
                />
                <YAxis stroke="#64748b" fontSize={9} tickFormatter={(v) => `$${v}`} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#ffffff',
                    borderColor: '#cbd5e1',
                    borderRadius: '10px',
                    fontSize: '11px',
                    boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
                  }}
                  formatter={(val: any, name: any, item: any) => [
                    formatCurrencyUSD(val),
                    `${name} (${item.payload.fullName || ''})`,
                  ]}
                />
                <Legend
                  wrapperStyle={{ fontSize: '11px', paddingTop: '10px' }}
                  iconType="circle"
                />
                <Bar dataKey="Real ($)" fill="#3b82f6" radius={[4, 4, 0, 0]}>
                  <LabelList
                    dataKey="Real ($)"
                    position="top"
                    fill="#1d4ed8"
                    fontSize={9}
                    fontWeight="bold"
                    formatter={(val: number) => (val > 0 ? `$${val}` : '')}
                  />
                </Bar>
                <Bar dataKey="Proyección ($)" fill="#94a3b8" radius={[4, 4, 0, 0]}>
                  <LabelList
                    dataKey="Proyección ($)"
                    position="top"
                    fill="#475569"
                    fontSize={9}
                    fontWeight="bold"
                    formatter={(val: number) => (val > 0 ? `$${val}` : '')}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Dedicated Section: Canal FV / Unidades de Negocio (Tiendas) */}
      <div className="bg-gradient-to-r from-purple-50/50 via-white to-slate-50 border border-purple-200/80 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-purple-100">
          <div className="flex items-center space-x-2.5">
            <div className="bg-purple-600/10 p-2 rounded-lg border border-purple-200">
              <Store className="w-5 h-5 text-purple-700" />
            </div>
            <div>
              <h3 className="text-sm font-black text-purple-950 uppercase tracking-tight">
                Canal FV — Unidades de Negocio (Bodegón, Farmacia, Espiga)
              </h3>
              <p className="text-xs text-purple-700 font-medium">
                Cuentas gestionadas directamente desde el departamento. Desglosadas de forma independiente para no alterar el reporte de cobranza en rutas mayoristas.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-3 bg-white px-3 py-1.5 rounded-lg border border-purple-200 text-xs">
            <span className="text-slate-500 font-medium">Total Recaudado Tiendas:</span>
            <span className="font-extrabold text-purple-900 font-mono text-sm">
              {formatCurrencyUSD(tiendasTotalUSD)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {tiendaRows.map((tRow) => (
            <div
              key={tRow.zona}
              className="bg-white border border-purple-100 rounded-xl p-3.5 shadow-2xs space-y-2 hover:border-purple-300 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-purple-900 uppercase">
                  Tienda {tRow.zona}
                </span>
                <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200">
                  Unidad de Negocio
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="text-[10px] text-slate-500 font-medium block">Recaudado Real:</span>
                  <span className="text-sm font-extrabold text-purple-800 font-mono">
                    {formatCurrencyUSD(tRow.totalZoneUSD)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 font-medium block">Proyección:</span>
                  <span className="text-sm font-extrabold text-indigo-700 font-mono">
                    {formatCurrencyUSD(tRow.projectionUSD)}
                  </span>
                </div>
              </div>

              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mt-1 flex">
                <div
                  className="bg-purple-600 h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      tRow.projectionUSD > 0
                        ? round2((tRow.totalZoneUSD / tRow.projectionUSD) * 100)
                        : 100
                    )}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Modal Modo Presentación para Gerencia */}
      {fullscreenChart && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-xs z-50 flex items-center justify-center p-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 w-full max-w-5xl shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200">
              <div className="flex items-center space-x-2">
                <BarChart3 className="w-6 h-6 text-indigo-600" />
                <div>
                  <h3 className="text-lg font-black text-slate-900 uppercase">
                    {fullscreenChart === 'VISITED' && '1. EFECTIVIDAD EN RUTAS VISITADAS (CANAL MAYORISTA)'}
                    {fullscreenChart === 'UNVISITED' && '2. EFECTIVIDAD EN RUTAS NO VISITADAS (CANAL MAYORISTA)'}
                    {fullscreenChart === 'TIENDAS' && '3. COMPARATIVA DE TIENDAS / UNIDADES DE NEGOCIO (FV)'}
                  </h3>
                  <p className="text-xs text-slate-500 font-medium">
                    Vista Ampliada de Alta Definición para Presentación a Dirección Gerencial
                  </p>
                </div>
              </div>
              <button
                onClick={() => setFullscreenChart(null)}
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 p-2 rounded-full transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="h-96 w-full pt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={
                    fullscreenChart === 'VISITED'
                      ? visitedChartData
                      : fullscreenChart === 'UNVISITED'
                      ? unvisitedChartData
                      : tiendasChartData
                  }
                  margin={{ top: 25, right: 30, left: 10, bottom: 45 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey="name"
                    stroke="#475569"
                    fontSize={12}
                    fontWeight="bold"
                    interval={0}
                    angle={-20}
                    textAnchor="end"
                  />
                  <YAxis stroke="#475569" fontSize={11} tickFormatter={(v) => `$${v}`} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#cbd5e1',
                      borderRadius: '12px',
                      boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)',
                    }}
                    formatter={(val: any) => [`$${val}`, 'Monto ($ USD)']}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '15px' }} />
                  <Bar
                    dataKey="Real ($)"
                    fill={
                      fullscreenChart === 'VISITED'
                        ? '#10b981'
                        : fullscreenChart === 'UNVISITED'
                        ? '#3b82f6'
                        : '#8b5cf6'
                    }
                    radius={[6, 6, 0, 0]}
                  >
                    <LabelList
                      dataKey="Real ($)"
                      position="top"
                      fill="#1e293b"
                      fontSize={11}
                      fontWeight="bold"
                      formatter={(val: number) => (val > 0 ? `$${val}` : '')}
                    />
                  </Bar>
                  <Bar dataKey="Proyección ($)" fill="#94a3b8" radius={[6, 6, 0, 0]}>
                    <LabelList
                      dataKey="Proyección ($)"
                      position="top"
                      fill="#334155"
                      fontSize={11}
                      fontWeight="bold"
                      formatter={(val: number) => (val > 0 ? `$${val}` : '')}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Matrix Table (Cuadro Sábado a Viernes) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-3 py-3">Vendedor</th>
                <th className="px-3 py-3">Zona / Unidad</th>
                <th className="px-3 py-3 text-center">Estatus Ruta</th>
                <th className="px-2 py-3 text-right">SÁB</th>
                <th className="px-2 py-3 text-right">DOM</th>
                <th className="px-2 py-3 text-right">LUN</th>
                <th className="px-2 py-3 text-right">MAR</th>
                <th className="px-2 py-3 text-right">MIÉ</th>
                <th className="px-2 py-3 text-right">JUE</th>
                <th className="px-2 py-3 text-right">VIE</th>
                <th className="px-3 py-3 text-right text-emerald-700 font-bold">TOTAL ZONA ($)</th>
                <th className="px-3 py-3 text-right text-indigo-700 font-bold">PROY. SEM ($)</th>
                <th className="px-3 py-3 text-right font-bold">BRECHA ($)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {vendorRows.map((row, idx) => {
                return (
                  <React.Fragment key={`${row.vendedor}_${row.zona}_${idx}`}>
                    <tr
                      className={`hover:bg-slate-50/80 transition-colors ${
                        !row.visited ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <td className="px-3 py-2.5 font-bold text-slate-900 flex items-center space-x-1">
                        <span>{row.vendedor}</span>
                      </td>

                      <td className="px-3 py-2.5 font-medium text-slate-800">
                        {row.isFVTienda ? (
                          <span className="text-purple-700 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 font-bold text-[10px]">
                            TIENDA {row.zona}
                          </span>
                        ) : (
                          row.zona
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-center">
                        <button
                          onClick={() => {
                            if (!isReadOnly) {
                              setRouteVisitedStatus(
                                weekCycle.weekKey,
                                row.vendedor,
                                row.zona,
                                !row.visited
                              );
                            }
                          }}
                          disabled={isReadOnly}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex items-center justify-center gap-1 mx-auto transition-all cursor-pointer ${
                            row.visited
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border-2 border-rose-300 shadow-xs'
                          }`}
                          title="Haga clic para cambiar estatus de ruta"
                        >
                          {row.visited ? (
                            <>
                              <CheckCircle className="w-3 h-3 text-emerald-600" />
                              <span>VISITADA</span>
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3 h-3 text-rose-600" />
                              <span>NO VISITADA</span>
                            </>
                          )}
                        </button>
                      </td>

                      {row.daysUSD.map((val, dIdx) => (
                        <td
                          key={dIdx}
                          className={`px-2 py-2.5 text-right font-mono text-[11px] ${
                            val > 0 ? 'text-slate-900 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {val > 0 ? `$${val}` : '-'}
                        </td>
                      ))}

                      <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-600 text-xs">
                        {formatCurrencyUSD(row.totalZoneUSD)}
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono text-indigo-700 text-xs">
                        {isReadOnly ? (
                          formatCurrencyUSD(row.projectionUSD)
                        ) : (
                          <input
                            type="number"
                            step="100"
                            min="0"
                            value={row.projectionUSD || ''}
                            onChange={(e) => {
                              const val = parseFloat(e.target.value) || 0;
                              const key = row.isFVTienda
                                ? `FV_${row.zona}`
                                : `${row.vendedor}_${row.zona}`;
                              setWeeklyProjection(weekCycle.weekKey, key, val);
                            }}
                            className="w-20 bg-white text-right font-mono text-indigo-700 border border-slate-300 rounded px-1.5 py-0.5 text-xs focus:ring-2 focus:ring-indigo-500 shadow-xs"
                          />
                        )}
                      </td>

                      <td
                        className={`px-3 py-2.5 text-right font-mono font-bold text-xs ${
                          row.brechaUSD >= 0 ? 'text-emerald-600' : 'text-rose-600'
                        }`}
                      >
                        {formatCurrencyUSD(row.brechaUSD)}
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>

            {/* Grand Total Footer */}
            <tfoot className="bg-slate-50 text-slate-900 font-bold border-t-2 border-slate-200 text-xs">
              <tr>
                <td colSpan={3} className="px-4 py-3.5 text-left uppercase tracking-wider">
                  GRAN TOTAL CONSOLIDADO SEMANAL
                </td>
                <td colSpan={7} className="px-2 py-3.5 text-center font-mono text-slate-500 text-[11px]">
                  Total Recaudado en Ciclo: {formatCurrencyBs(grandTotalUSD * weekAvgRate)}
                </td>
                <td className="px-3 py-3.5 text-right font-mono text-emerald-700 text-sm">
                  {formatCurrencyUSD(grandTotalUSD)}
                </td>
                <td className="px-3 py-3.5 text-right font-mono text-indigo-700 text-sm">
                  {formatCurrencyUSD(grandProjectionUSD)}
                </td>
                <td
                  className={`px-3 py-3.5 text-right font-mono text-sm ${
                    grandBrechaUSD >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {formatCurrencyUSD(grandBrechaUSD)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};

