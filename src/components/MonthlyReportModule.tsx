import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { formatCurrencyUSD, formatCurrencyBs, exportToExcel, exportToPDF, round2 } from '../lib/utils';
import { VENDEDORES, TIENDAS } from '../lib/constants';
import {
  FileBarChart2,
  Calendar,
  FileSpreadsheet,
  FileText,
  Building2,
  Store,
  Compass,
  CheckCircle2,
  AlertCircle,
  Receipt,
  Download,
} from 'lucide-react';

export const MonthlyReportModule: React.FC = () => {
  const { records, getRateForDate } = useApp();

  // Date Range Selection (Default to current month 2026-08-01 to 2026-08-31)
  const [startDate, setStartDate] = useState<string>('2026-08-01');
  const [endDate, setEndDate] = useState<string>('2026-08-31');

  // Filter records within date range
  const monthRecords = useMemo(() => {
    return records.filter((r) => r.fecha >= startDate && r.fecha <= endDate);
  }, [records, startDate, endDate]);

  // Overall Totals
  const totalUSD = useMemo(() => {
    return round2(monthRecords.reduce((acc, r) => acc + r.montoUSD, 0));
  }, [monthRecords]);

  const totalBs = useMemo(() => {
    return round2(monthRecords.reduce((acc, r) => acc + r.montoBs, 0));
  }, [monthRecords]);

  // 1. Desglose por Unidades de Negocio / Tiendas (BODEGÓN, FARMACIA, ESPIGA)
  const tiendasBreakdown = useMemo(() => {
    const map: Record<string, { count: number; montoUSD: number; montoBs: number }> = {
      BODEGON: { count: 0, montoUSD: 0, montoBs: 0 },
      FARMACIA: { count: 0, montoUSD: 0, montoBs: 0 },
      ESPIGA: { count: 0, montoUSD: 0, montoBs: 0 },
    };

    monthRecords.forEach((r) => {
      if (r.tienda && map[r.tienda]) {
        map[r.tienda].count += 1;
        map[r.tienda].montoUSD += r.montoUSD;
        map[r.tienda].montoBs += r.montoBs;
      }
    });

    return Object.entries(map).map(([tienda, data]) => ({
      tienda,
      count: data.count,
      montoUSD: round2(data.montoUSD),
      montoBs: round2(data.montoBs),
      percentage: totalUSD > 0 ? round2((data.montoUSD / totalUSD) * 100) : 0,
    }));
  }, [monthRecords, totalUSD]);

  // 2. Desglose por Rutas Comerciales y Canales Regulares
  const vendorsBreakdown = useMemo(() => {
    const map: Record<string, { count: number; montoUSD: number; montoBs: number }> = {};

    VENDEDORES.forEach((v) => {
      map[v] = { count: 0, montoUSD: 0, montoBs: 0 };
    });

    monthRecords.forEach((r) => {
      if (!map[r.vendedor]) {
        map[r.vendedor] = { count: 0, montoUSD: 0, montoBs: 0 };
      }
      map[r.vendedor].count += 1;
      map[r.vendedor].montoUSD += r.montoUSD;
      map[r.vendedor].montoBs += r.montoBs;
    });

    return Object.entries(map).map(([vendedor, data]) => ({
      vendedor,
      count: data.count,
      montoUSD: round2(data.montoUSD),
      montoBs: round2(data.montoBs),
      percentage: totalUSD > 0 ? round2((data.montoUSD / totalUSD) * 100) : 0,
    }));
  }, [monthRecords, totalUSD]);

  // 3. Resumen de Conciliación Bancaria Mensual
  const reconciliationSummary = useMemo(() => {
    let conciliadoBancoUSD = 0;
    let conciliadoBancoBs = 0;

    let extemporaneoUSD = 0;
    let extemporaneoBs = 0;

    let cruceUSD = 0;
    let cruceBs = 0;

    let retencionUSD = 0;
    let retencionBs = 0;

    monthRecords.forEach((r) => {
      if (r.impacto === 'Ingreso Banco Hoy') {
        conciliadoBancoUSD += r.montoUSD;
        conciliadoBancoBs += r.montoBs;
      } else if (r.impacto === 'Ingreso Fecha Anterior / Extemporáneo') {
        extemporaneoUSD += r.montoUSD;
        extemporaneoBs += r.montoBs;
      } else if (r.impacto === 'Cruce de Cuentas') {
        cruceUSD += r.montoUSD;
        cruceBs += r.montoBs;
      } else if (r.impacto === 'Retención (IVA / ISLR)') {
        retencionUSD += r.montoUSD;
        retencionBs += r.montoBs;
      }
    });

    const noConciliadoUSD = extemporaneoUSD + cruceUSD + retencionUSD;
    const noConciliadoBs = extemporaneoBs + cruceBs + retencionBs;

    return {
      conciliadoBancoUSD: round2(conciliadoBancoUSD),
      conciliadoBancoBs: round2(conciliadoBancoBs),

      extemporaneoUSD: round2(extemporaneoUSD),
      extemporaneoBs: round2(extemporaneoBs),

      cruceUSD: round2(cruceUSD),
      cruceBs: round2(cruceBs),

      retencionUSD: round2(retencionUSD),
      retencionBs: round2(retencionBs),

      noConciliadoUSD: round2(noConciliadoUSD),
      noConciliadoBs: round2(noConciliadoBs),

      granTotalUSD: round2(conciliadoBancoUSD + noConciliadoUSD),
      granTotalBs: round2(conciliadoBancoBs + noConciliadoBs),
    };
  }, [monthRecords]);

  // Export Excel
  const handleExportExcel = () => {
    const summarySheet = [
      { Concepto: 'Rango Mensual Evaluado', Valor: `${startDate} al ${endDate}` },
      { Concepto: 'GRAN TOTAL COBRANZA MENSUAL ($)', Valor: totalUSD },
      { Concepto: 'GRAN TOTAL COBRANZA MENSUAL (Bs)', Valor: totalBs },
      { Concepto: 'Total Conciliado en Banco ($)', Valor: reconciliationSummary.conciliadoBancoUSD },
      { Concepto: 'Total No Conciliado ($)', Valor: reconciliationSummary.noConciliadoUSD },
      { Concepto: '  - Pagos Extemporáneos ($)', Valor: reconciliationSummary.extemporaneoUSD },
      { Concepto: '  - Cruces de Cuentas ($)', Valor: reconciliationSummary.cruceUSD },
      { Concepto: '  - Retenciones IVA/ISLR ($)', Valor: reconciliationSummary.retencionUSD },
    ];

    const tiendasSheet = tiendasBreakdown.map((t) => ({
      'Unidad / Tienda': t.tienda,
      'Cant. Trx': t.count,
      'Total Recaudado ($)': t.montoUSD,
      'Total Recaudado (Bs)': t.montoBs,
      '% Participación': `${t.percentage}%`,
    }));

    const rutasSheet = vendorsBreakdown.map((v) => ({
      'Vendedor / Canal': v.vendedor,
      'Cant. Trx': v.count,
      'Total Recaudado ($)': v.montoUSD,
      'Total Recaudado (Bs)': v.montoBs,
      '% Participación': `${v.percentage}%`,
    }));

    exportToExcel(`Reporte_Mensual_Ejecutivo_${startDate}_al_${endDate}.xlsx`, [
      { sheetName: 'Resumen Cierre Mes', data: summarySheet },
      { sheetName: 'Unidades de Negocio', data: tiendasSheet },
      { sheetName: 'Rutas Comerciales', data: rutasSheet },
    ]);
  };

  // Export PDF
  const handleExportPDF = () => {
    const headers = ['VENDEDOR / CANAL', 'TRX', 'RECAUDADO (Bs.)', 'RECAUDADO ($ USD)', '% PART.'];

    const rows = vendorsBreakdown.map((v) => [
      v.vendedor,
      v.count,
      formatCurrencyBs(v.montoBs),
      formatCurrencyUSD(v.montoUSD),
      `${v.percentage}%`,
    ]);

    exportToPDF(
      'REPORTE MENSUAL GERENCIAL - CIERRE DE MES Y PRESENTACIÓN A JUNTA DIRECTIVA',
      `Periodo: ${startDate} al ${endDate} | Total Cobrado: ${formatCurrencyUSD(totalUSD)} | Flujo Banco: ${formatCurrencyUSD(reconciliationSummary.conciliadoBancoUSD)}`,
      headers,
      rows,
      `Reporte_Mensual_Ejecutivo_${startDate}_al_${endDate}.pdf`
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 p-6 rounded-xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <FileBarChart2 className="w-6 h-6 text-indigo-600" />
            <h2 className="text-xl font-extrabold text-slate-900">
              Módulo de Reporte Mensual Gerencial (Cierre de Mes)
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            Consolidación acumulada del periodo para junta directiva, gerencia general y auditoría financiera
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Date Selector */}
          <div className="flex items-center space-x-2 bg-slate-50 border border-slate-300 px-3 py-1.5 rounded-lg text-xs">
            <Calendar className="w-4 h-4 text-indigo-600" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-transparent text-slate-900 font-mono focus:outline-none text-xs"
            />
            <span className="text-slate-400 font-semibold">al</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-transparent text-slate-900 font-mono focus:outline-none text-xs"
            />
          </div>

          <button
            onClick={handleExportExcel}
            className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Excel</span>
          </button>

          <button
            onClick={handleExportPDF}
            className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition-colors cursor-pointer shadow-xs"
          >
            <FileText className="w-4 h-4 text-rose-600" />
            <span>PDF</span>
          </button>
        </div>
      </div>

      {/* Top Gran Total Card */}
      <div className="bg-slate-900 border border-slate-800 p-6 rounded-xl shadow-xs flex flex-col md:flex-row items-center justify-between gap-4 text-white">
        <div>
          <span className="text-xs font-bold text-emerald-400 uppercase tracking-widest block mb-1">
            GRAN TOTAL COBRANZA MENSUAL ACUMULADA
          </span>
          <div className="flex items-baseline space-x-3">
            <span className="text-3xl sm:text-4xl font-black text-white font-mono">
              {formatCurrencyUSD(totalUSD)}
            </span>
            <span className="text-base font-bold text-slate-300 font-mono">
              ({formatCurrencyBs(totalBs)})
            </span>
          </div>
        </div>

        <div className="flex items-center space-x-4 text-right text-xs">
          <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700">
            <span className="text-slate-400 block text-[10px] font-medium">Conciliado Banco:</span>
            <strong className="text-emerald-400 text-sm font-mono">
              {formatCurrencyUSD(reconciliationSummary.conciliadoBancoUSD)}
            </strong>
          </div>
          <div className="bg-slate-800/80 p-3 rounded-lg border border-slate-700">
            <span className="text-slate-400 block text-[10px] font-medium">Sin Flujo Directo:</span>
            <strong className="text-amber-300 text-sm font-mono">
              {formatCurrencyUSD(reconciliationSummary.noConciliadoUSD)}
            </strong>
          </div>
        </div>
      </div>

      {/* 3. Resumen de Conciliación Bancaria Mensual */}
      <div className="bg-white border border-slate-200 p-6 rounded-xl shadow-xs space-y-4">
        <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 pb-2 border-b border-slate-100">
          <Building2 className="w-4 h-4 text-indigo-600" />
          3. Resumen de Conciliación Bancaria Mensual
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          {/* Conciliado en Banco */}
          <div className="bg-white p-4 rounded-xl border-2 border-emerald-500/80 space-y-2 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-emerald-700 uppercase">
                A. Total Conciliado en Banco
              </span>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-bold text-slate-900 font-mono">
              {formatCurrencyUSD(reconciliationSummary.conciliadoBancoUSD)}
            </p>
            <p className="text-slate-500 font-mono">
              {formatCurrencyBs(reconciliationSummary.conciliadoBancoBs)}
            </p>
            <p className="text-[10px] text-emerald-700 font-semibold pt-2 border-t border-slate-100">
              Ingreso efectivo real entrado a cuentas en el mes
            </p>
          </div>

          {/* No Conciliado / Sin Impacto Directo */}
          <div className="bg-white p-4 rounded-xl border-2 border-amber-500/80 space-y-2 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-amber-700 uppercase">
                B. Total No Conciliado en Banco
              </span>
              <AlertCircle className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-bold text-slate-900 font-mono">
              {formatCurrencyUSD(reconciliationSummary.noConciliadoUSD)}
            </p>
            <p className="text-slate-500 font-mono">
              {formatCurrencyBs(reconciliationSummary.noConciliadoBs)}
            </p>
            <div className="pt-2 border-t border-slate-100 text-[10px] space-y-1 text-slate-600 font-medium">
              <div className="flex justify-between">
                <span>- Extemporáneos:</span>
                <strong className="font-mono text-slate-900">
                  {formatCurrencyUSD(reconciliationSummary.extemporaneoUSD)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>- Cruces de Cuentas:</span>
                <strong className="font-mono text-slate-900">
                  {formatCurrencyUSD(reconciliationSummary.cruceUSD)}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>- Retenciones IVA/ISLR:</span>
                <strong className="font-mono text-slate-900">
                  {formatCurrencyUSD(reconciliationSummary.retencionUSD)}
                </strong>
              </div>
            </div>
          </div>

          {/* Gran Total */}
          <div className="bg-white p-4 rounded-xl border-2 border-indigo-500/80 space-y-2 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-indigo-700 uppercase">
                C. Gran Total Cobranza (A + B)
              </span>
              <Receipt className="w-4 h-4 text-indigo-600" />
            </div>
            <p className="text-2xl font-bold text-slate-900 font-mono">
              {formatCurrencyUSD(reconciliationSummary.granTotalUSD)}
            </p>
            <p className="text-slate-500 font-mono">
              {formatCurrencyBs(reconciliationSummary.granTotalBs)}
            </p>
            <p className="text-[10px] text-indigo-700 font-semibold pt-2 border-t border-slate-100">
              Suma total conciliado + no conciliado que rebaja cartera
            </p>
          </div>
        </div>
      </div>

      {/* Grid: 1. Unidades de Negocio & 2. Rutas Comerciales */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Unidades de Negocio / Tiendas */}
        <div className="bg-white border border-slate-200 p-6 rounded-xl shadow-xs space-y-4">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 pb-2 border-b border-slate-100">
            <Store className="w-4 h-4 text-indigo-600" />
            1. Desglose por Unidades de Negocio (Tiendas)
          </h3>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                <tr>
                  <th className="px-3.5 py-2.5">Unidad / Tienda</th>
                  <th className="px-3.5 py-2.5 text-center">Trx</th>
                  <th className="px-3.5 py-2.5 text-right">Recaudado (Bs.)</th>
                  <th className="px-3.5 py-2.5 text-right">Recaudado ($)</th>
                  <th className="px-3.5 py-2.5 text-right">% Part.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tiendasBreakdown.map((t) => (
                  <tr key={t.tienda} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3.5 py-2.5 font-bold text-slate-900">TIENDA {t.tienda}</td>
                    <td className="px-3.5 py-2.5 text-center font-mono text-slate-600">{t.count}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-slate-600">
                      {formatCurrencyBs(t.montoBs)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold text-emerald-600">
                      {formatCurrencyUSD(t.montoUSD)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-indigo-700 font-semibold">
                      {t.percentage}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* 2. Rutas Comerciales y Canales Regulares */}
        <div className="bg-white border border-slate-200 p-6 rounded-xl shadow-xs space-y-4">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 pb-2 border-b border-slate-100">
            <Compass className="w-4 h-4 text-indigo-600" />
            2. Desglose por Rutas Comerciales y Canal FV
          </h3>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase text-[11px]">
                <tr>
                  <th className="px-3.5 py-2.5">Vendedor / Ruta</th>
                  <th className="px-3.5 py-2.5 text-center">Trx</th>
                  <th className="px-3.5 py-2.5 text-right">Recaudado (Bs.)</th>
                  <th className="px-3.5 py-2.5 text-right">Recaudado ($)</th>
                  <th className="px-3.5 py-2.5 text-right">% Part.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {vendorsBreakdown.map((v) => (
                  <tr key={v.vendedor} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3.5 py-2.5 font-bold text-slate-900">{v.vendedor}</td>
                    <td className="px-3.5 py-2.5 text-center font-mono text-slate-600">{v.count}</td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-slate-600">
                      {formatCurrencyBs(v.montoBs)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold text-emerald-600">
                      {formatCurrencyUSD(v.montoUSD)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-indigo-700 font-semibold">
                      {v.percentage}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
