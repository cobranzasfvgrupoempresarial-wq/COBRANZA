import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { formatCurrencyUSD, formatCurrencyBs, exportToExcel, exportToPDF, round2 } from '../lib/utils';
import { BANCOS } from '../lib/constants';
import {
  Building2,
  Calendar,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  AlertTriangle,
  ArrowRightLeft,
  Receipt,
  Download,
} from 'lucide-react';

export const FinanceDailyReportModule: React.FC = () => {
  const { records, selectedDate, setSelectedDate, getRateForDate, currentUser } = useApp();

  const [targetDate, setTargetDate] = useState<string>(selectedDate);
  const currentRate = getRateForDate(targetDate);

  // Available dates in dataset
  const availableDatesWithCounts = useMemo(() => {
    const map: Record<string, number> = {};
    records.forEach((r) => {
      if (r.fecha) {
        map[r.fecha] = (map[r.fecha] || 0) + 1;
      }
    });
    return Object.entries(map)
      .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
      .map(([date, count]) => ({ date, count }));
  }, [records]);

  // Filter records for target date
  const dayRecords = useMemo(() => {
    return records.filter((r) => r.fecha === targetDate);
  }, [records, targetDate]);

  // Total Global
  const totalGlobalUSD = useMemo(() => {
    return round2(dayRecords.reduce((acc, r) => acc + r.montoUSD, 0));
  }, [dayRecords]);

  const totalGlobalBs = useMemo(() => {
    return round2(dayRecords.reduce((acc, r) => acc + r.montoBs, 0));
  }, [dayRecords]);

  // Impact Breakdown
  const bancoHoyUSD = useMemo(() => {
    return round2(
      dayRecords
        .filter((r) => r.impacto === 'Ingreso Banco Hoy')
        .reduce((acc, r) => acc + r.montoUSD, 0)
    );
  }, [dayRecords]);

  const bancoHoyBs = useMemo(() => {
    return round2(
      dayRecords
        .filter((r) => r.impacto === 'Ingreso Banco Hoy')
        .reduce((acc, r) => acc + r.montoBs, 0)
    );
  }, [dayRecords]);

  const extemporaneoUSD = useMemo(() => {
    return round2(
      dayRecords
        .filter((r) => r.impacto === 'Ingreso Fecha Anterior / Extemporáneo')
        .reduce((acc, r) => acc + r.montoUSD, 0)
    );
  }, [dayRecords]);

  const extemporaneoBs = useMemo(() => {
    return round2(
      dayRecords
        .filter((r) => r.impacto === 'Ingreso Fecha Anterior / Extemporáneo')
        .reduce((acc, r) => acc + r.montoBs, 0)
    );
  }, [dayRecords]);

  const cruceCuentasUSD = useMemo(() => {
    return round2(
      dayRecords
        .filter((r) => r.impacto === 'Cruce de Cuentas')
        .reduce((acc, r) => acc + r.montoUSD, 0)
    );
  }, [dayRecords]);

  const cruceCuentasBs = useMemo(() => {
    return round2(
      dayRecords
        .filter((r) => r.impacto === 'Cruce de Cuentas')
        .reduce((acc, r) => acc + r.montoBs, 0)
    );
  }, [dayRecords]);

  const retencionesUSD = useMemo(() => {
    return round2(
      dayRecords
        .filter((r) => r.impacto === 'Retención (IVA / ISLR)')
        .reduce((acc, r) => acc + r.montoUSD, 0)
    );
  }, [dayRecords]);

  const retencionesBs = useMemo(() => {
    return round2(
      dayRecords
        .filter((r) => r.impacto === 'Retención (IVA / ISLR)')
        .reduce((acc, r) => acc + r.montoBs, 0)
    );
  }, [dayRecords]);

  // Arqueo por Banco (Only real flow into bank: "Ingreso Banco Hoy")
  const arqueoPorBanco = useMemo(() => {
    const map: Record<
      string,
      { count: number; realBs: number; realUSD: number; nonCashUSD: number }
    > = {};

    BANCOS.forEach((b) => {
      map[b] = { count: 0, realBs: 0, realUSD: 0, nonCashUSD: 0 };
    });

    dayRecords.forEach((r) => {
      if (!map[r.banco]) {
        map[r.banco] = { count: 0, realBs: 0, realUSD: 0, nonCashUSD: 0 };
      }
      map[r.banco].count += 1;
      if (r.impacto === 'Ingreso Banco Hoy') {
        map[r.banco].realBs += r.montoBs;
        map[r.banco].realUSD += r.montoUSD;
      } else {
        map[r.banco].nonCashUSD += r.montoUSD;
      }
    });

    return Object.entries(map)
      .map(([banco, data]) => ({
        banco,
        count: data.count,
        realBs: round2(data.realBs),
        realUSD: round2(data.realUSD),
        nonCashUSD: round2(data.nonCashUSD),
      }))
      .filter((item) => item.count > 0 || item.realUSD > 0);
  }, [dayRecords]);

  // Export Excel
  const handleExportExcel = () => {
    const summarySheet = [
      { Concepto: 'Fecha de Reporte', Valor: targetDate },
      { Concepto: 'Tasa Oficial del Día (Bs/$)', Valor: currentRate },
      { Concepto: 'Analista Responsable', Valor: currentUser.name },
      { Concepto: 'TOTAL GLOBAL RECAUDADO ($)', Valor: totalGlobalUSD },
      { Concepto: 'TOTAL GLOBAL RECAUDADO (Bs)', Valor: totalGlobalBs },
      { Concepto: 'Ingreso Efectivo Banco Hoy ($)', Valor: bancoHoyUSD },
      { Concepto: 'Pagos Fechas Anteriores / Extemp ($)', Valor: extemporaneoUSD },
      { Concepto: 'Cruces de Cuentas ($)', Valor: cruceCuentasUSD },
      { Concepto: 'Retenciones IVA/ISLR ($)', Valor: retencionesUSD },
    ];

    const arqueoSheet = arqueoPorBanco.map((a) => ({
      'Banco / Cuenta': a.banco,
      'Cantidad Trx': a.count,
      'Flujo Real Entrada Bs.': a.realBs,
      'Flujo Real Entrada USD $': a.realUSD,
      'Cruces / Retenciones USD $': a.nonCashUSD,
    }));

    exportToExcel(`Mini_Reporte_Finanzas_${targetDate}.xlsx`, [
      { sheetName: 'Resumen Ejecutivo', data: summarySheet },
      { sheetName: 'Arqueo por Banco', data: arqueoSheet },
    ]);
  };

  // Export PDF
  const handleExportPDF = () => {
    const headers = [
      'Código Banco / Cuenta',
      'Cant. Trx',
      'Flujo Real Entrada Bs.',
      'Flujo Real Entrada $ USD',
      'Cruces / Retenciones $ USD',
    ];

    const rows = arqueoPorBanco.map((a) => [
      a.banco,
      a.count,
      formatCurrencyBs(a.realBs),
      formatCurrencyUSD(a.realUSD),
      formatCurrencyUSD(a.nonCashUSD),
    ]);

    exportToPDF(
      'MINI-REPORTE DIARIO DE CONCILIACIÓN Y ARQUEO PARA FINANZAS',
      `Fecha: ${targetDate} | Tasa Día: Bs. ${currentRate.toFixed(2)} | Total Banco Hoy: ${formatCurrencyUSD(bancoHoyUSD)} | Total Recaudado: ${formatCurrencyUSD(totalGlobalUSD)}`,
      headers,
      rows,
      `Mini_Reporte_Finanzas_${targetDate}.pdf`
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 p-6 rounded-xl shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <Building2 className="w-6 h-6 text-emerald-600" />
            <h2 className="text-xl font-extrabold text-slate-900">
              Mini-Reporte Diario para Finanzas (Conciliación & Arqueo)
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            Resumen ejecutivo compacto de flujo de caja real entrado a bancos y arqueo por cuenta
          </p>
        </div>

        <div className="flex items-center space-x-2.5">
          <div className="flex items-center space-x-2 bg-slate-50 border border-slate-300 px-3 py-1.5 rounded-lg text-xs">
            <Calendar className="w-4 h-4 text-indigo-600" />
            <input
              type="date"
              value={targetDate}
              onChange={(e) => {
                setTargetDate(e.target.value);
                setSelectedDate(e.target.value);
              }}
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
            <span>PDF Compacto</span>
          </button>
        </div>
      </div>

      {/* Available Dates Quick Selector */}
      {availableDatesWithCounts.length > 0 && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center gap-2 text-xs shadow-xs">
          <span className="text-[11px] font-bold text-slate-600 mr-1">Seleccionar Día para el Reporte:</span>
          {availableDatesWithCounts.map(({ date, count }) => {
            const isActive = targetDate === date;
            return (
              <button
                key={date}
                onClick={() => {
                  setTargetDate(date);
                  setSelectedDate(date);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center space-x-1.5 ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-xs font-bold'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-300'
                }`}
              >
                <span>📅 {date}</span>
                <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                  isActive ? 'bg-indigo-800 text-indigo-100' : 'bg-slate-100 text-slate-600'
                }`}>
                  {count} soportes
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Header Metadata Card */}
      <div className="bg-white border border-slate-200 p-6 rounded-xl grid grid-cols-1 md:grid-cols-3 gap-4 text-xs shadow-xs">
        <div>
          <span className="text-slate-500 font-medium block mb-1">Fecha del Reporte:</span>
          <span className="text-base font-bold text-slate-900 font-mono">{targetDate}</span>
        </div>
        <div>
          <span className="text-slate-500 font-medium block mb-1">Tasa Aplicada del Día:</span>
          <span className="text-base font-bold text-emerald-700 font-mono">
            Bs. {currentRate.toFixed(2)} / $
          </span>
        </div>
        <div>
          <span className="text-slate-500 font-medium block mb-1">Analista a Cargo:</span>
          <span className="text-base font-bold text-indigo-700">{currentUser.name}</span>
        </div>
      </div>

      {/* Total Recaudado Global Header */}
      <div className="bg-slate-900 text-white border border-slate-800 p-6 rounded-xl shadow-xs text-center space-y-2">
        <p className="text-xs font-bold text-emerald-400 uppercase tracking-widest">
          TOTAL GLOBAL RECAUDADO DEL DÍA (REBAJA CARTERA TOTAL)
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <span className="text-3xl sm:text-4xl font-black text-white font-mono">
            {formatCurrencyUSD(totalGlobalUSD)}
          </span>
          <span className="text-lg sm:text-xl font-bold text-slate-300 font-mono">
            ({formatCurrencyBs(totalGlobalBs)})
          </span>
        </div>
      </div>

      {/* Desglose de Flujo Real Bancario */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Ingreso Banco Hoy */}
        <div className="bg-white border-2 border-indigo-500/80 p-5 rounded-xl shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-700 uppercase">1. Ingreso Banco Hoy</span>
            <CheckCircle2 className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono">
            {formatCurrencyUSD(bancoHoyUSD)}
          </p>
          <p className="text-xs text-slate-500 font-mono">{formatCurrencyBs(bancoHoyBs)}</p>
          <div className="pt-2 border-t border-slate-100 text-[11px] text-emerald-700 font-semibold">
            Entrada REAL a cuentas bancarias
          </div>
        </div>

        {/* 2. Extemporáneos */}
        <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-purple-700 uppercase">
              2. Pagos Extemporáneos
            </span>
            <Calendar className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono">
            {formatCurrencyUSD(extemporaneoUSD)}
          </p>
          <p className="text-xs text-slate-500 font-mono">{formatCurrencyBs(extemporaneoBs)}</p>
          <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 font-medium">
            Abona a deuda / NO afecta banco hoy
          </div>
        </div>

        {/* 3. Cruces */}
        <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-700 uppercase">3. Cruces Cuentas</span>
            <ArrowRightLeft className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono">
            {formatCurrencyUSD(cruceCuentasUSD)}
          </p>
          <p className="text-xs text-slate-500 font-mono">{formatCurrencyBs(cruceCuentasBs)}</p>
          <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 font-medium">
            Ajuste operativo / Sin flujo dinero
          </div>
        </div>

        {/* 4. Retenciones */}
        <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-700 uppercase">4. Retenciones Tributarias</span>
            <Receipt className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl font-bold text-slate-900 font-mono">
            {formatCurrencyUSD(retencionesUSD)}
          </p>
          <p className="text-xs text-slate-500 font-mono">{formatCurrencyBs(retencionesBs)}</p>
          <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500 font-medium">
            Soportes IVA/ISLR / Sin flujo dinero
          </div>
        </div>
      </div>

      {/* Table: Arqueo por Banco */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs space-y-4 p-6">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <Building2 className="w-4 h-4 text-indigo-600" />
            Tabla de Arqueo por Banco (Flujo Real Entrado Hoy)
          </h3>
          <span className="text-xs text-slate-500 font-medium">Fecha: {targetDate}</span>
        </div>

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-4 py-3">Código de Banco / Cuenta</th>
                <th className="px-4 py-3 text-center">Cant. Trx</th>
                <th className="px-4 py-3 text-right">Flujo Real Entrada (Bs.)</th>
                <th className="px-4 py-3 text-right">Flujo Real Entrada ($ USD)</th>
                <th className="px-4 py-3 text-right">Cruces / Retenciones ($ USD)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {arqueoPorBanco.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500 font-medium">
                    No se registran movimientos bancarios en la fecha seleccionada.
                  </td>
                </tr>
              ) : (
                arqueoPorBanco.map((row) => (
                  <tr key={row.banco} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-bold text-slate-900">{row.banco}</td>
                    <td className="px-4 py-3 text-center font-mono text-slate-600">{row.count}</td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600">
                      {formatCurrencyBs(row.realBs)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-bold text-emerald-600">
                      {formatCurrencyUSD(row.realUSD)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-amber-700">
                      {formatCurrencyUSD(row.nonCashUSD)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot className="bg-slate-50 font-bold text-slate-900 border-t-2 border-slate-200">
              <tr>
                <td className="px-4 py-3 uppercase">Gran Total Arqueo</td>
                <td className="px-4 py-3 text-center font-mono">
                  {arqueoPorBanco.reduce((acc, a) => acc + a.count, 0)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-slate-800">
                  {formatCurrencyBs(bancoHoyBs)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-emerald-700 text-sm">
                  {formatCurrencyUSD(bancoHoyUSD)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-amber-700">
                  {formatCurrencyUSD(extemporaneoUSD + cruceCuentasUSD + retencionesUSD)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
