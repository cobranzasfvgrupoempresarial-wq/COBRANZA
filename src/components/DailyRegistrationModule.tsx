import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import * as XLSX from 'xlsx';
import {
  DailyRecord,
  Vendedor,
  Zona,
  Tienda,
  Banco,
  TipoImpacto,
} from '../types';
import {
  VENDEDORES,
  ZONAS,
  TIENDAS,
  BANCOS,
  TIPOS_IMPACTO,
  VENDEDOR_ZONAS_MAP,
  normalizeVendorAndZone,
} from '../lib/constants';
import { formatCurrencyUSD, formatCurrencyBs, exportToExcel, exportToPDF, round2 } from '../lib/utils';
import { RestoreAndSyncData } from './RestoreAndSyncData';
import { ImportExcelModal } from './ImportExcelModal';
import {
  PlusCircle,
  Search,
  Filter,
  Download,
  Edit2,
  Trash2,
  DollarSign,
  Calendar,
  Lock,
  AlertCircle,
  Building,
  CheckCircle,
  FileSpreadsheet,
  FileText,
  ReceiptText,
  Upload,
  X,
  FileDown,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  KeyRound,
  Eye,
  EyeOff,
  Sparkles,
  Zap,
  Check,
} from 'lucide-react';

// Clean text for flexible key comparison (removes accents, spaces and non-alphanumeric chars)
const cleanHeaderKey = (k: any): string => {
  if (k === undefined || k === null) return '';
  return String(k)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
};

// Helpers for robust Excel date, number and column parsing
const parseExcelDate = (val: any, fallbackDate: string): string => {
  if (val === undefined || val === null || val === '') return fallbackDate;

  if (val instanceof Date) {
    if (!isNaN(val.getTime())) {
      const yyyy = val.getFullYear();
      const mm = String(val.getMonth() + 1).padStart(2, '0');
      const dd = String(val.getDate()).padStart(2, '0');
      return `${yyyy}-${mm}-${dd}`;
    }
    return fallbackDate;
  }

  const num = typeof val === 'number' ? val : parseFloat(String(val));
  if (!isNaN(num) && num > 30000 && num < 80000) {
    try {
      const parsed = XLSX.SSF.parse_date_code(num);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        const yyyy = parsed.y;
        const mm = String(parsed.m).padStart(2, '0');
        const dd = String(parsed.d).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
      }
    } catch (e) {
      // ignore error
    }
  }

  const str = String(val).trim();
  if (!str) return fallbackDate;

  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  const matchDMY = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (matchDMY) {
    const day = matchDMY[1].padStart(2, '0');
    const month = matchDMY[2].padStart(2, '0');
    let year = matchDMY[3];
    if (year.length === 2) year = '20' + year;
    return `${year}-${month}-${day}`;
  }

  const matchYMD = str.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})$/);
  if (matchYMD) {
    const year = matchYMD[1];
    const month = matchYMD[2].padStart(2, '0');
    const day = matchYMD[3].padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  return fallbackDate;
};

const parseExcelNumber = (val: any): number => {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;

  let str = String(val)
    .replace(/[$Bs\s]/gi, '')
    .replace(/[^\d.,\-+]/g, '')
    .trim();
  if (!str) return 0;

  // Handle formats like 1.250,50 vs 1,250.50
  if (str.includes(',') && str.includes('.')) {
    if (str.indexOf('.') < str.indexOf(',')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }

  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
};

const getRowValue = (row: any, keywords: string[]): any => {
  if (!row || typeof row !== 'object') return undefined;

  // 1. Direct exact match
  for (const kw of keywords) {
    if (row[kw] !== undefined && row[kw] !== null && String(row[kw]).trim() !== '') {
      return row[kw];
    }
  }

  // 2. Normalized clean key match
  const rowKeys = Object.keys(row);
  const cleanedKeywords = keywords.map(cleanHeaderKey);

  for (let i = 0; i < cleanedKeywords.length; i++) {
    const ckw = cleanedKeywords[i];
    if (!ckw) continue;
    const foundKey = rowKeys.find((k) => cleanHeaderKey(k) === ckw);
    if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null && String(row[foundKey]).trim() !== '') {
      return row[foundKey];
    }
  }

  // 3. Substring match
  for (let i = 0; i < cleanedKeywords.length; i++) {
    const ckw = cleanedKeywords[i];
    if (!ckw || ckw.length < 3) continue;
    const foundKey = rowKeys.find((k) => cleanHeaderKey(k).includes(ckw));
    if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null && String(row[foundKey]).trim() !== '') {
      return row[foundKey];
    }
  }

  return undefined;
};

const getRowValueExcluding = (row: any, keywords: string[], excludeSubstrings: string[] = []): any => {
  if (!row || typeof row !== 'object') return undefined;

  const rowKeys = Object.keys(row);
  const cleanedKeywords = keywords.map(cleanHeaderKey);
  const cleanedExcludes = excludeSubstrings.map(cleanHeaderKey);

  // Exact or normalized match excluding certain patterns
  for (let i = 0; i < cleanedKeywords.length; i++) {
    const ckw = cleanedKeywords[i];
    if (!ckw) continue;
    const foundKey = rowKeys.find((k) => {
      const ck = cleanHeaderKey(k);
      if (ck !== ckw) return false;
      return !cleanedExcludes.some((ex) => ex && ck.includes(ex));
    });
    if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null && String(row[foundKey]).trim() !== '') {
      return row[foundKey];
    }
  }

  for (let i = 0; i < cleanedKeywords.length; i++) {
    const ckw = cleanedKeywords[i];
    if (!ckw || ckw.length < 3) continue;
    const foundKey = rowKeys.find((k) => {
      const ck = cleanHeaderKey(k);
      if (!ck.includes(ckw)) return false;
      return !cleanedExcludes.some((ex) => ex && ck.includes(ex));
    });
    if (foundKey && row[foundKey] !== undefined && row[foundKey] !== null && String(row[foundKey]).trim() !== '') {
      return row[foundKey];
    }
  }

  return undefined;
};

export const DailyRegistrationModule: React.FC = () => {
  const {
    records,
    addRecord,
    addMultipleRecords,
    updateRecord,
    deleteRecord,
    deleteMultipleRecords,
    clearAllRecords,
    currentUser,
    isAnalyst,
    isReadOnly,
    selectedDate,
    setSelectedDate,
    exchangeRates,
    getRateForDate,
    setRateForDate,
    vendedores: appVendedores,
    zonas: appZonas,
    vendedorZonasMap: appVendedorZonasMap,
  } = useApp();

  const vendedoresList = appVendedores && appVendedores.length > 0 ? appVendedores : VENDEDORES;
  const zonasList = appZonas && appZonas.length > 0 ? appZonas : ZONAS;
  const vendedorZonasMap = appVendedorZonasMap || VENDEDOR_ZONAS_MAP;

  const currentRate = getRateForDate(selectedDate);

  // Filters State
  const [filterDate, setFilterDate] = useState<string>(selectedDate);
  const [filterVendedor, setFilterVendedor] = useState<string>('TODOS');
  const [filterBanco, setFilterBanco] = useState<string>('TODOS');
  const [filterImpacto, setFilterImpacto] = useState<string>('TODOS');
  const [searchTerm, setSearchTerm] = useState<string>('');

  // Modal State for Manual Entry
  const [showModal, setShowModal] = useState<boolean>(false);
  const [editingRecord, setEditingRecord] = useState<DailyRecord | null>(null);

  // Deletion & Selection States
  const [recordToDelete, setRecordToDelete] = useState<DailyRecord | null>(null);
  const [showClearAllModal, setShowClearAllModal] = useState<boolean>(false);
  const [clearPasswordInput, setClearPasswordInput] = useState<string>('');
  const [clearPasswordError, setClearPasswordError] = useState<string | null>(null);
  const [showClearPassword, setShowClearPassword] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showDeleteBatchModal, setShowDeleteBatchModal] = useState<boolean>(false);

  // Rate Modal State
  const [showRateModal, setShowRateModal] = useState<boolean>(false);
  const [rateInput, setRateInput] = useState<string>('');

  // Modal State for Excel Import
  const [showImportModal, setShowImportModal] = useState<boolean>(false);
  const [assignToSelectedDate, setAssignToSelectedDate] = useState<boolean>(true);
  const [parsedExcelRows, setParsedExcelRows] = useState<(Omit<DailyRecord, 'id' | 'createdAt'> & { fechaTransaccion?: string })[]>([]);
  const [rawExcelData, setRawExcelData] = useState<any[]>([]);
  const [importFileName, setImportFileName] = useState<string>('');
  const [importResult, setImportResult] = useState<{
    added: number;
    skipped: number;
    skippedRecords?: { ref: string; banco: string; cliente: string; montoBs: number; montoUSD: number; fecha: string }[];
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // Normalize raw excel data rows into DailyRecord format using system's registered exchange rate per row date
  const normalizeExcelRows = useCallback((rawData: any[]) => {
    if (!Array.isArray(rawData)) return [];

    const results: (Omit<DailyRecord, 'id' | 'createdAt'> & { fechaTransaccion?: string })[] = [];

    rawData.forEach((row, idx) => {
      if (!row || typeof row !== 'object') return;

      // Extract client name
      const clienteRaw = String(
        getRowValue(row, [
          'Cliente',
          'CLIENTE',
          'cliente',
          'Razon Social',
          'RAZON SOCIAL',
          'RAZÓN SOCIAL',
          'Razon_Social',
          'Nombre Cliente',
          'Nombre',
          'NOMBRE',
          'Titular',
          'TITULAR',
          'Pagador',
          'PAGADOR',
          'Empresa',
          'EMPRESA',
          'Destinatario',
        ]) || ''
      ).trim();

      // Check if this is a summary/total row to skip
      const clienteLower = clienteRaw.toLowerCase();
      if (
        clienteLower.includes('total general') ||
        clienteLower === 'total' ||
        clienteLower === 'totales' ||
        clienteLower === 'resumen' ||
        clienteLower === 'subtotal'
      ) {
        return;
      }

      // Date Extraction
      const rawFecha = getRowValue(row, [
        'Fecha',
        'FECHA',
        'fecha',
        'Date',
        'DATE',
        'Dia',
        'DIA',
        'Fecha Cobro',
        'FECHA COBRO',
        'Fecha Deposito',
        'FECHA DEPOSITO',
        'Fecha Pago',
        'FECHA PAGO',
        'Fecha Transaccion',
        'FECHA TRANSACCION',
        'F. Operación',
        'F. Operacion',
        'F. Deposito',
        'F_Operacion',
        'F_Deposito',
        'F_Pago',
        'Fecha Operación',
        'Fecha Operacion',
        'FECHA VALOR',
        'Fecha Valor',
      ]);
      const rowFecha = parseExcelDate(rawFecha, selectedDate);

      // Report date is set to selectedDate if assignToSelectedDate is enabled
      const reportFecha = assignToSelectedDate ? selectedDate : rowFecha;

      // --- Vendedor & Zona Extraction using Robust Normalizer ---
      const vendedorRaw = String(
        getRowValue(row, [
          'Vendedor',
          'VENDEDOR',
          'vendedor',
          'Cobrador',
          'COBRADOR',
          'Asesor',
          'ASESOR',
          'Ejecutivo',
          'EJECUTIVO',
          'AGENTE',
          'Agente',
          'Nombre Vendedor',
          'NOMBRE VENDEDOR',
          'VEND',
          'Vend',
          'Promotor',
          'PROMOTOR',
          'Vendedor / Asesor',
          'Vendedor/Asesor',
          'Ruta / Vendedor',
        ]) || ''
      ).trim();

      const zonaRaw = String(
        getRowValue(row, [
          'Zona',
          'ZONA',
          'zona',
          'Ruta',
          'RUTA',
          'Lugar',
          'LUGAR',
          'Ciudad',
          'CIUDAD',
          'Region',
          'REGION',
          'Sector',
          'SECTOR',
          'Ubicacion',
          'UBICACION',
          'Personal',
          'PERSONAL',
          'Municipio',
          'MUNICIPIO',
          'Localidad',
        ]) || ''
      ).trim();

      const normVZ = normalizeVendorAndZone(vendedorRaw, zonaRaw, vendedorZonasMap);
      const vendedor = normVZ.vendedor;
      const zona = normVZ.zona;

      // --- Tienda Extraction ---
      const tiendaRaw = String(
        getRowValue(row, ['Tienda', 'TIENDA', 'tienda', 'Sucursal', 'SUCURSAL', 'sucursal', 'Sede', 'SEDE', 'Almacen', 'ALMACEN']) || 'NINGUNA'
      ).trim();
      const tienda = TIENDAS.find((t) => t.toLowerCase().trim() === tiendaRaw.toLowerCase().trim()) || (tiendaRaw || 'NINGUNA');

      // --- Banco Extraction ---
      const bancoRaw = String(
        getRowValue(row, [
          'Banco',
          'BANCO',
          'banco',
          'Cuenta',
          'CUENTA',
          'cuenta',
          'Banco / Cuenta',
          'BANCO/CUENTA',
          'Banco/Cuenta',
          'Entidad',
          'ENTIDAD',
          'Forma de Pago',
          'FORMA DE PAGO',
          'Metodo',
          'METODO',
          'Método',
          'Banco Origen',
          'Banco Destino',
          'BANCO DESTINO',
          'BANCO ORIGEN',
          'Tipo Pago',
          'Medio de Pago',
        ]) || ''
      ).trim();

      let banco: string = 'Venezuela 0098';
      if (bancoRaw) {
        const bLower = bancoRaw.toLowerCase();
        const matchedB = BANCOS.find((b) => b.toLowerCase().trim() === bLower);
        if (matchedB) {
          banco = matchedB;
        } else if (bLower.includes('venezuela') || bLower.includes('bdv') || bLower.includes('0098')) {
          banco = 'Venezuela 0098';
        } else if (bLower.includes('banesco') || bLower.includes('1234')) {
          banco = 'Banesco 1234';
        } else if (bLower.includes('mercantil')) {
          banco = 'Mercantil';
        } else if (bLower.includes('zelle')) {
          banco = 'Zelle';
        } else if (bLower.includes('efectivo')) {
          banco = 'Efectivo $';
        } else {
          banco = bancoRaw;
        }
      }

      // --- Reference Extraction ---
      const refRaw = getRowValue(row, [
        'Referencia',
        'REFERENCIA',
        'referencia',
        'Ref',
        'REF',
        'Documento',
        'DOCUMENTO',
        'Nro',
        'NRO',
        'Comprobante',
        'COMPROBANTE',
        'Nro Ref',
        'NRO REF',
        'Num Ref',
        'N° Referencia',
        'Nro. Referencia',
        'N° Transferencia',
        'Nro Control',
        'NRO OPERACION',
        'Nro. Operacion',
        'Nro Operación',
        'Secuencia',
        'SECUENCIA',
        'Recibo',
        'RECIBO',
      ]);
      const ref = String(refRaw !== undefined ? refRaw : `REF-IMP-${idx + 1}`).trim();

      const cliente = clienteRaw || 'Cliente Importado';

      // --- Tasa de Cambio Extraction from Row or System ---
      const rawTasaVal = getRowValue(row, [
        'Tasa',
        'TASA',
        'tasa',
        'Tasa de Cambio',
        'TASA DE CAMBIO',
        'Tasa Bs/$',
        'Tasa Oficial',
        'TASA OFICIAL',
        'Tasa BCV',
        'TASA BCV',
        'Rate',
        'RATE',
        'Tipo de Cambio',
        'TIPO DE CAMBIO',
      ]);
      const excelRowTasa = parseExcelNumber(rawTasaVal);

      // --- Monto Bs & USD Extraction ---
      let rawBsVal = getRowValueExcluding(
        row,
        [
          'Monto_Bs',
          'Monto Bs',
          'MONTO BS',
          'Monto (Bs)',
          'Monto (Bs.)',
          'MONTO_BS',
          'MONTO BS.',
          'MontoBs',
          'Monto en Bs',
          'MONTO EN BS',
          'Bolivares',
          'BOLIVARES',
          'Bs',
          'BS',
          'Bs.',
          'DEBITO BS',
          'CREDITO BS',
          'IMPORTE BS',
          'TOTAL BS',
          'Monto Bolívares',
          'Monto Bolivares',
        ],
        ['$', 'usd', 'dolar', 'dólar', 'dolares', 'dólares']
      );

      let rawUSDVal = getRowValueExcluding(
        row,
        [
          'Monto_USD',
          'Monto USD',
          'MONTO USD',
          'Monto ($)',
          'Monto ($USD)',
          'Monto USD ($)',
          'MONTO_USD',
          'MontoUSD',
          'Monto en $',
          'MONTO EN $',
          'Monto en USD',
          'Dolares',
          'DOLARES',
          'DOLAR',
          'Dólares',
          'Monto $',
          'MONTO $',
          'USD',
          '$',
          'TOTAL USD',
          'IMPORTE USD',
          'Monto Dólares',
          'Monto Dolares',
        ],
        ['bs', 'bolivar', 'bolívares', 'bolivares']
      );

      // Fallback if neither specific column was found but a generic column exists
      if (rawBsVal === undefined && rawUSDVal === undefined) {
        const genericVal = getRowValue(row, ['Monto', 'MONTO', 'Total', 'TOTAL', 'DEBITO', 'CREDITO', 'IMPORTE', 'Importe', 'Monto Transacción', 'Monto Total']);
        if (genericVal !== undefined) {
          const parsedGen = parseExcelNumber(genericVal);
          if (parsedGen > 500) {
            rawBsVal = genericVal;
          } else {
            rawUSDVal = genericVal;
          }
        }
      }

      let montoBs = parseExcelNumber(rawBsVal);
      let montoUSD = parseExcelNumber(rawUSDVal);

      // If both amounts are 0 and there's no reference or client info, skip this row
      if (montoBs === 0 && montoUSD === 0 && (!refRaw || refRaw === '')) {
        return;
      }

      // Determine active rate for calculation
      let activeRate = 0;
      if (excelRowTasa > 0) {
        activeRate = excelRowTasa;
      } else if (montoBs > 0 && montoUSD > 0) {
        activeRate = round2(montoBs / montoUSD);
      } else if (exchangeRates[rowFecha] && exchangeRates[rowFecha] > 0) {
        activeRate = exchangeRates[rowFecha];
      } else if (exchangeRates[selectedDate] && exchangeRates[selectedDate] > 0) {
        activeRate = exchangeRates[selectedDate];
      } else if (currentRate > 0) {
        activeRate = currentRate;
      } else {
        activeRate = 70; // safe sensible fallback rate
      }

      if (montoBs > 0 && montoUSD > 0) {
        montoBs = round2(montoBs);
        montoUSD = round2(montoUSD);
      } else if (montoBs > 0 && activeRate > 0) {
        montoUSD = round2(montoBs / activeRate);
        montoBs = round2(montoBs);
      } else if (montoUSD > 0 && activeRate > 0) {
        montoBs = round2(montoUSD * activeRate);
        montoUSD = round2(montoUSD);
      } else {
        montoBs = round2(montoBs);
        montoUSD = round2(montoUSD);
      }

      const impactoRaw = String(
        getRowValue(row, ['Impacto', 'IMPACTO', 'impacto', 'Tipo Impacto', 'Origen', 'ORIGEN', 'Tipo', 'TIPO']) || ''
      ).trim();

      let impacto: TipoImpacto = 'Ingreso Banco Hoy';
      if (TIPOS_IMPACTO.includes(impactoRaw as TipoImpacto)) {
        impacto = impactoRaw as TipoImpacto;
      } else if (rowFecha !== selectedDate) {
        impacto = 'Ingreso Fecha Anterior / Extemporáneo';
      }

      let notas = String(
        getRowValue(row, ['Notas', 'NOTAS', 'notas', 'Observaciones', 'OBSERVACIONES', 'observaciones', 'Detalle', 'DETALLE', 'detalle', 'Concepto', 'CONCEPTOS', 'Comentarios', 'COMENTARIOS']) || ''
      ).trim();

      if (rowFecha !== selectedDate && assignToSelectedDate && !notas.includes(rowFecha)) {
        notas = notas ? `[Fecha Banco: ${rowFecha}] ${notas}` : `[Fecha Banco: ${rowFecha}]`;
      }

      results.push({
        fecha: reportFecha,
        fechaTransaccion: rowFecha,
        tasa: activeRate,
        vendedor: vendedor as Vendedor,
        zona: zona as Zona,
        tienda: tienda as Tienda,
        banco: banco as Banco,
        ref,
        cliente,
        montoBs,
        montoUSD,
        impacto,
        notas,
        analista: currentUser.name,
      });
    });

    return results;
  }, [assignToSelectedDate, exchangeRates, selectedDate, currentRate, vendedorZonasMap, currentUser.name]);

  // Recalculate parsed rows whenever raw Excel data, system rates, or assignment mode change
  useEffect(() => {
    if (rawExcelData.length > 0) {
      const normalizedRows = normalizeExcelRows(rawExcelData);
      setParsedExcelRows(normalizedRows);
    } else {
      setParsedExcelRows([]);
    }
  }, [rawExcelData, exchangeRates, assignToSelectedDate, normalizeExcelRows]);

  // Identify dates in the uploaded Excel that do NOT have a registered exchange rate in the system
  const missingRateDates = useMemo(() => {
    if (!parsedExcelRows || parsedExcelRows.length === 0) return [];
    const datesSet = new Set<string>();
    parsedExcelRows.forEach((r) => {
      const txDate = r.fechaTransaccion || r.fecha;
      if (!exchangeRates[txDate] || exchangeRates[txDate] <= 0) {
        datesSet.add(txDate);
      }
    });
    return Array.from(datesSet);
  }, [parsedExcelRows, exchangeRates]);

  // Apply current rate to all missing dates with one click
  const handleApplyCurrentRateToAll = () => {
    const rateToUse = currentRate > 0 ? currentRate : 70;
    missingRateDates.forEach((dateStr) => {
      setRateForDate(dateStr, rateToUse);
    });
  };

  // Download pre-formatted Excel template
  const handleDownloadTemplate = () => {
    const templateData = [
      {
        Fecha: selectedDate,
        Vendedor: vendedoresList[0] || 'Kevin',
        Zona: zonasList[0] || 'Boconó',
        Tienda: 'NINGUNA',
        Banco: 'Venezuela 0098',
        Referencia: 'REF-100201',
        Cliente: 'Abastos y Delicateses El Sol C.A.',
        Monto_Bs: 3425.00,
        Monto_USD: 50.00,
        Tasa: currentRate > 0 ? currentRate : 68.50,
        Impacto: 'Ingreso Banco Hoy',
        Notas: 'Pago parcial de factura #4502',
      },
      {
        Fecha: selectedDate,
        Vendedor: vendedoresList[1] || 'Roberto',
        Zona: zonasList[1] || 'Valera',
        Tienda: 'NINGUNA',
        Banco: 'Banesco 1234',
        Referencia: 'REF-100202',
        Cliente: 'Inversiones Los Andes F.P.',
        Monto_Bs: 6850.00,
        Monto_USD: 100.00,
        Tasa: currentRate > 0 ? currentRate : 68.50,
        Impacto: 'Ingreso Banco Hoy',
        Notas: 'Transferencia directa',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Plantilla_Bajadas');
    XLSX.writeFile(wb, 'Plantilla_Bajadas_Diarias_Cobranzas.xlsx');
  };

  // Process uploaded Excel/CSV File with arrayBuffer and smart header detection
  const processExcelFile = (file: File) => {
    setImportError(null);
    setImportResult(null);
    setImportFileName(file.name);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result as ArrayBuffer;
        if (!buffer) {
          setImportError('No se pudo leer el archivo seleccionado.');
          return;
        }

        const data = new Uint8Array(buffer);
        const wb = XLSX.read(data, { type: 'array', cellDates: true });

        if (!wb || !wb.SheetNames || wb.SheetNames.length === 0) {
          setImportError('El archivo Excel no contiene hojas de cálculo válidas.');
          return;
        }

        // Find the sheet with the most rows/content
        let bestSheet = wb.Sheets[wb.SheetNames[0]];
        let maxRows = 0;

        for (const sheetName of wb.SheetNames) {
          const sheet = wb.Sheets[sheetName];
          if (sheet && sheet['!ref']) {
            const rawSheetData: any[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });
            if (rawSheetData.length > maxRows) {
              maxRows = rawSheetData.length;
              bestSheet = sheet;
            }
          }
        }

        // Try standard conversion first
        let rawData: any[] = XLSX.utils.sheet_to_json(bestSheet, { defval: '' });

        // If rawData is empty or keys are unhelpful (like __EMPTY), scan 2D matrix for real header row
        if (
          !rawData ||
          rawData.length === 0 ||
          Object.keys(rawData[0] || {}).every((k) => k.startsWith('__EMPTY'))
        ) {
          const matrix: any[][] = XLSX.utils.sheet_to_json(bestSheet, { header: 1 });
          const keywords = ['fecha', 'vendedor', 'monto', 'cliente', 'banco', 'ref', 'dolar', 'bolivar', 'total'];
          let headerRowIdx = -1;

          for (let r = 0; r < Math.min(matrix.length, 25); r++) {
            const row = matrix[r];
            if (Array.isArray(row)) {
              const matchCount = row.filter((cell) => {
                const s = cleanHeaderKey(cell);
                return keywords.some((kw) => s.includes(kw));
              }).length;

              if (matchCount >= 2) {
                headerRowIdx = r;
                break;
              }
            }
          }

          if (headerRowIdx >= 0) {
            const headers = matrix[headerRowIdx].map((h: any, i: number) => String(h || `COL_${i}`).trim());
            const rows: any[] = [];
            for (let r = headerRowIdx + 1; r < matrix.length; r++) {
              const rowData = matrix[r];
              if (Array.isArray(rowData) && rowData.some((c) => c !== undefined && c !== null && String(c).trim() !== '')) {
                const obj: Record<string, any> = {};
                headers.forEach((h, i) => {
                  obj[h] = rowData[i] !== undefined ? rowData[i] : '';
                });
                rows.push(obj);
              }
            }
            rawData = rows;
          }
        }

        if (!rawData || rawData.length === 0) {
          setImportError('El archivo Excel está vacío o no contiene registros válidos.');
          setParsedExcelRows([]);
          setRawExcelData([]);
          return;
        }

        setRawExcelData(rawData);
        const normalized = normalizeExcelRows(rawData);
        setParsedExcelRows(normalized);

        if (normalized.length === 0) {
          setImportError('No se pudo extraer ninguna fila válida de cobro del archivo subido.');
        }
      } catch (err: any) {
        console.error('Error al procesar archivo:', err);
        setImportError(`Error al leer el archivo: ${err?.message || 'Asegúrese de subir un .xlsx, .xls o .csv válido'}`);
        setParsedExcelRows([]);
        setRawExcelData([]);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleConfirmExcelImport = () => {
    if (parsedExcelRows.length === 0) return;

    if (isReadOnly) {
      alert('⚠️ Su perfil actual es de solo lectura. No dispone de permisos para registrar cobros.');
      return;
    }

    // Auto-save rates for any dates in this import that don't have one in the system
    const defaultRate = currentRate > 0 ? currentRate : 70;
    parsedExcelRows.forEach((r) => {
      const txDate = r.fechaTransaccion || r.fecha;
      const rateToSave = r.tasa > 0 ? r.tasa : defaultRate;
      if (!exchangeRates[txDate] || exchangeRates[txDate] <= 0) {
        setRateForDate(txDate, rateToSave);
      }
      if (!exchangeRates[r.fecha] || exchangeRates[r.fecha] <= 0) {
        setRateForDate(r.fecha, rateToSave);
      }
    });

    // Run batch add
    const res = addMultipleRecords(parsedExcelRows);
    setImportResult(res);

    // Collect distinct dates from the imported records
    const distinctImportedDates = Array.from(new Set(parsedExcelRows.map((r) => r.fecha)));

    // Adjust view filters so the newly imported records are visible immediately on the table
    if (distinctImportedDates.length === 1) {
      setFilterDate(distinctImportedDates[0]);
      setSelectedDate(distinctImportedDates[0]);
    } else {
      setFilterDate('TODAS');
    }

    // Clear raw data and preview table
    setParsedExcelRows([]);
    setRawExcelData([]);
  };

  // Form State
  const [formData, setFormData] = useState<{
    fecha: string;
    tasa: number;
    vendedor: Vendedor;
    zona: Zona;
    tienda: Tienda;
    banco: Banco;
    ref: string;
    cliente: string;
    montoBs: number;
    montoUSD: number;
    impacto: TipoImpacto;
    notas: string;
  }>({
    fecha: selectedDate,
    tasa: currentRate,
    vendedor: 'Kevin',
    zona: 'Boconó',
    tienda: 'NINGUNA',
    banco: 'Venezuela 0098',
    ref: '',
    cliente: '',
    montoBs: 0,
    montoUSD: 0,
    impacto: 'Ingreso Banco Hoy',
    notas: '',
  });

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

  // Filtered records
  const filteredRecords = useMemo(() => {
    return records.filter((rec) => {
      if (filterDate && filterDate !== 'TODAS' && rec.fecha !== filterDate) return false;
      if (filterVendedor !== 'TODOS' && rec.vendedor !== filterVendedor) return false;
      if (filterBanco !== 'TODOS' && rec.banco !== filterBanco) return false;
      if (filterImpacto !== 'TODOS' && rec.impacto !== filterImpacto) return false;
      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const matchRef = (rec.ref || '').toLowerCase().includes(term);
        const matchCliente = (rec.cliente || '').toLowerCase().includes(term);
        const matchAnalista = (rec.analista || '').toLowerCase().includes(term);
        const matchVendedor = (rec.vendedor || '').toLowerCase().includes(term);
        const matchBanco = (rec.banco || '').toLowerCase().includes(term);
        const matchFecha = (rec.fecha || '').toLowerCase().includes(term);
        if (!matchRef && !matchCliente && !matchAnalista && !matchVendedor && !matchBanco && !matchFecha) return false;
      }
      return true;
    });
  }, [records, filterDate, filterVendedor, filterBanco, filterImpacto, searchTerm]);

  // Totals for filtered records
  const totalUSD = useMemo(() => {
    return round2(filteredRecords.reduce((acc, r) => acc + r.montoUSD, 0));
  }, [filteredRecords]);

  const totalBs = useMemo(() => {
    return round2(filteredRecords.reduce((acc, r) => acc + r.montoBs, 0));
  }, [filteredRecords]);

  const totalBancoHoyUSD = useMemo(() => {
    return round2(
      filteredRecords
        .filter((r) => r.impacto === 'Ingreso Banco Hoy')
        .reduce((acc, r) => acc + r.montoUSD, 0)
    );
  }, [filteredRecords]);

  const totalNoBancoUSD = useMemo(() => {
    return round2(
      filteredRecords
        .filter((r) => r.impacto !== 'Ingreso Banco Hoy')
        .reduce((acc, r) => acc + r.montoUSD, 0)
    );
  }, [filteredRecords]);

  // Selection & Batch Delete Handlers
  const handleSelectAll = () => {
    if (selectedIds.length === filteredRecords.length && filteredRecords.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredRecords.map((r) => r.id));
    }
  };

  const handleSelectRecord = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleConfirmDeleteBatch = () => {
    if (selectedIds.length === 0 || isReadOnly) return;
    deleteMultipleRecords(selectedIds);
    setSelectedIds([]);
    setShowDeleteBatchModal(false);
  };

  const handleConfirmClearAll = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isReadOnly) return;

    const validPasswords = ['1234', 'admin', 'fv2026', 'master2026', 'cobranzas2026', 'admin123', 'master123'];
    const trimmed = clearPasswordInput.trim().toLowerCase();

    if (!trimmed) {
      setClearPasswordError('Por favor ingrese la clave de seguridad de administración.');
      return;
    }

    if (!validPasswords.includes(trimmed)) {
      setClearPasswordError('Clave de seguridad incorrecta. Verifique la contraseña de administración.');
      return;
    }

    clearAllRecords();
    setSelectedIds([]);
    setShowClearAllModal(false);
    setClearPasswordInput('');
    setClearPasswordError(null);
  };

  const handleConfirmDeleteSingle = () => {
    if (!recordToDelete || isReadOnly) return;
    deleteRecord(recordToDelete.id);
    setSelectedIds((prev) => prev.filter((id) => id !== recordToDelete.id));
    setRecordToDelete(null);
  };

  const handleOpenRateModal = () => {
    setRateInput(currentRate.toString());
    setShowRateModal(true);
  };

  const handleSaveRate = () => {
    const parsed = parseFloat(rateInput);
    if (!isNaN(parsed) && parsed > 0) {
      setRateForDate(filterDate, parsed);
    }
    setShowRateModal(false);
  };

  // Handle opening modal for new record
  const handleOpenCreateModal = () => {
    if (isReadOnly) return;
    setEditingRecord(null);
    setFormData({
      fecha: selectedDate,
      tasa: currentRate,
      vendedor: 'Kevin',
      zona: VENDEDOR_ZONAS_MAP['Kevin'][0],
      tienda: 'NINGUNA',
      banco: 'Venezuela 0098',
      ref: '',
      cliente: '',
      montoBs: 0,
      montoUSD: 0,
      impacto: 'Ingreso Banco Hoy',
      notas: '',
    });
    setShowModal(true);
  };

  // Handle opening modal for edit
  const handleOpenEditModal = (record: DailyRecord) => {
    if (isReadOnly) return;
    setEditingRecord(record);
    setFormData({
      fecha: record.fecha,
      tasa: record.tasa,
      vendedor: record.vendedor,
      zona: record.zona,
      tienda: record.tienda,
      banco: record.banco,
      ref: record.ref,
      cliente: record.cliente,
      montoBs: record.montoBs,
      montoUSD: record.montoUSD,
      impacto: record.impacto,
      notas: record.notas || '',
    });
    setShowModal(true);
  };

  // Auto calculate USD when Bs or Tasa changes in modal
  const handleBsChange = (bsVal: number) => {
    const rate = formData.tasa || currentRate;
    const calcUSD = rate > 0 ? round2(bsVal / rate) : 0;
    setFormData((prev) => ({ ...prev, montoBs: bsVal, montoUSD: calcUSD }));
  };

  const handleUSDChange = (usdVal: number) => {
    const rate = formData.tasa || currentRate;
    const calcBs = round2(usdVal * rate);
    setFormData((prev) => ({ ...prev, montoUSD: usdVal, montoBs: calcBs }));
  };

  // Form Submit
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly) return;

    if (editingRecord) {
      updateRecord({
        ...editingRecord,
        fecha: formData.fecha,
        tasa: formData.tasa,
        vendedor: formData.vendedor,
        zona: formData.zona,
        tienda: formData.tienda,
        banco: formData.banco,
        ref: formData.ref,
        cliente: formData.cliente,
        montoBs: formData.montoBs,
        montoUSD: formData.montoUSD,
        impacto: formData.impacto,
        notas: formData.notas,
      });
    } else {
      addRecord({
        fecha: formData.fecha,
        tasa: formData.tasa,
        vendedor: formData.vendedor,
        zona: formData.zona,
        tienda: formData.tienda,
        banco: formData.banco,
        ref: formData.ref,
        cliente: formData.cliente,
        montoBs: formData.montoBs,
        montoUSD: formData.montoUSD,
        impacto: formData.impacto,
        notas: formData.notas,
        analista: currentUser.name,
      });
    }

    setShowModal(false);
  };

  // Export to Excel
  const handleExportExcel = () => {
    const exportData = filteredRecords.map((r) => ({
      Analista: r.analista,
      'Fecha Cobro': r.fecha,
      'Tasa Bs/$': r.tasa,
      Vendedor: r.vendedor,
      Zona: r.zona,
      Tienda: r.tienda,
      'Banco / Cuenta': r.banco,
      Referencia: r.ref,
      Cliente: r.cliente,
      'Monto Bs.': r.montoBs,
      'Monto USD $': r.montoUSD,
      'Tipo Impacto / Origen': r.impacto,
      Notas: r.notas || '',
    }));

    exportToExcel(`Bajadas_Diarias_${filterDate || 'Todas'}.xlsx`, [
      { sheetName: 'Registros Diarios', data: exportData },
    ]);
  };

  // Export to PDF
  const handleExportPDF = () => {
    const headers = [
      'Analista',
      'Fecha',
      'Vendedor',
      'Zona',
      'Banco',
      'Ref',
      'Cliente',
      'Monto Bs.',
      'Monto $',
      'Tipo Impacto',
    ];

    const rows = filteredRecords.map((r) => [
      r.analista,
      r.fecha,
      r.vendedor,
      r.zona,
      r.banco,
      r.ref,
      r.cliente,
      formatCurrencyBs(r.montoBs),
      formatCurrencyUSD(r.montoUSD),
      r.impacto,
    ]);

    exportToPDF(
      'REGISTRO DIARIO DE BAJADAS DE CUENTAS (FUENTE ÚNICA DE VERDAD)',
      `Filtro Fecha: ${filterDate || 'Todas'} | Tasa del Día: Bs. ${currentRate.toFixed(2)} | Total Recaudado: ${formatCurrencyUSD(totalUSD)}`,
      headers,
      rows,
      `Bajadas_Diarias_${filterDate || 'Todas'}.pdf`
    );
  };

  return (
    <div className="space-y-6">
      {/* Componente de Restauración y Sincronización Histórica Multi-Dispositivo */}
      <RestoreAndSyncData />

      {/* Read-Only Warning Banner */}
      {isReadOnly && (
        <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl flex items-center justify-between text-amber-800 text-xs font-medium shadow-xs">
          <div className="flex items-center space-x-2">
            <Lock className="w-4 h-4 text-amber-600" />
            <span>
              <strong>Modo Lectura Únicamente:</strong> Su rol actual (Proyección) le permite revisar las bajadas diarias pero no crear ni editar registros.
            </span>
          </div>
        </div>
      )}

      {/* Header & Global Rate Control */}
      <div className="bg-white border border-slate-200 p-6 rounded-xl shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
              <ReceiptText className="w-6 h-6 text-indigo-600" />
              Bajadas Diarias de Cuentas (Fuente Única de Verdad)
            </h2>
            <p className="text-xs text-slate-500 mt-1 font-medium">
              Registro operacional primario que alimenta automáticamente la consolidación semanal, reportes de finanzas y tableros
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {!isReadOnly && (
              <>
                <button
                  onClick={handleOpenCreateModal}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-xs font-bold flex items-center space-x-2 transition-colors cursor-pointer shadow-xs"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Registrar Cobro</span>
                </button>

                <button
                  onClick={() => {
                    setShowImportModal(true);
                    setParsedExcelRows([]);
                    setImportFileName('');
                    setImportResult(null);
                    setImportError(null);
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-xs font-bold flex items-center space-x-2 transition-colors cursor-pointer shadow-xs"
                >
                  <Upload className="w-4 h-4" />
                  <span>Importar Excel</span>
                </button>

                {records.length > 0 && (
                  <button
                    onClick={() => {
                      setClearPasswordInput('');
                      setClearPasswordError(null);
                      setShowClearPassword(false);
                      setShowClearAllModal(true);
                    }}
                    className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 px-3.5 py-2 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition-colors cursor-pointer shadow-xs"
                    title="Eliminar todos los registros existentes y reiniciar tableros a 0 (requiere clave)"
                  >
                    <Trash2 className="w-4 h-4 text-rose-600" />
                    <span>Vaciar Todo (Dejar en 0)</span>
                  </button>
                )}
              </>
            )}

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

        {/* Global Daily Exchange Rate Banner & Available Dates Selector */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5 text-xs shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-600" />
              <span className="text-slate-700 font-bold">Filtro de Fecha:</span>
              
              <button
                onClick={() => {
                  setFilterDate('TODAS');
                }}
                className={`px-3 py-1 rounded-lg font-bold text-xs cursor-pointer transition-all ${
                  filterDate === 'TODAS'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100'
                }`}
              >
                📋 Ver Todo el Histórico ({records.length})
              </button>

              <div className="flex items-center space-x-1">
                <input
                  type="date"
                  value={filterDate === 'TODAS' ? '' : filterDate}
                  onChange={(e) => {
                    const newDate = e.target.value;
                    if (newDate) {
                      setFilterDate(newDate);
                      setSelectedDate(newDate);
                    }
                  }}
                  className="bg-white border border-slate-300 text-slate-900 px-2.5 py-1 rounded-lg text-xs font-mono focus:border-indigo-500 focus:outline-none shadow-xs"
                />
              </div>
            </div>

            <div className="flex items-center space-x-3">
              <span className="text-slate-600 font-semibold">Tasa del Día ({filterDate === 'TODAS' ? selectedDate : filterDate}):</span>
              <span className="font-mono font-bold text-emerald-700 text-sm">
                Bs. {currentRate.toFixed(2)} / $
              </span>
              {!isReadOnly && (
                <button
                  onClick={handleOpenRateModal}
                  className="text-[11px] bg-white hover:bg-slate-100 text-indigo-700 px-2.5 py-1 rounded-lg border border-slate-300 font-semibold cursor-pointer shadow-xs"
                >
                  Cambiar Tasa
                </button>
              )}
            </div>
          </div>

          {/* Quick Date Pills for All Days with Records */}
          {availableDatesWithCounts.length > 0 && (
            <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-500 mr-1">Días con registros en sistema:</span>
              {availableDatesWithCounts.map(({ date, count }) => {
                const isActive = filterDate === date;
                return (
                  <button
                    key={date}
                    onClick={() => {
                      setFilterDate(date);
                      setSelectedDate(date);
                    }}
                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-medium transition-colors cursor-pointer flex items-center space-x-1 ${
                      isActive
                        ? 'bg-indigo-600 text-white font-bold shadow-xs'
                        : 'bg-white hover:bg-indigo-50 text-slate-700 border border-slate-200'
                    }`}
                  >
                    <span>📅 {date}</span>
                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                      isActive ? 'bg-indigo-800 text-indigo-100' : 'bg-slate-100 text-slate-600'
                    }`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Total Registros
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 font-mono">{filteredRecords.length}</p>
          <p className="text-[11px] text-slate-500 mt-1 font-medium">Soportes contabilizados</p>
        </div>

        <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Total Recaudado ($ USD)
          </p>
          <p className="text-2xl font-bold text-emerald-600 mt-1 font-mono">
            {formatCurrencyUSD(totalUSD)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono">{formatCurrencyBs(totalBs)}</p>
        </div>

        <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Ingreso Efectivo Banco Hoy
          </p>
          <p className="text-2xl font-bold text-indigo-600 mt-1 font-mono">
            {formatCurrencyUSD(totalBancoHoyUSD)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-medium">
            Flujo directo caja ({totalUSD > 0 ? ((totalBancoHoyUSD / totalUSD) * 100).toFixed(1) : 0}%)
          </p>
        </div>

        <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Cruces, Retenciones / Extemp.
          </p>
          <p className="text-2xl font-bold text-amber-600 mt-1 font-mono">
            {formatCurrencyUSD(totalNoBancoUSD)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-medium">Bajan cartera / Sin flujo hoy</p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
          <div className="flex items-center space-x-2 text-slate-700 font-bold">
            <Filter className="w-4 h-4 text-indigo-600" />
            <span>Filtros de Búsqueda:</span>
          </div>

          <div className="relative flex-1 max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Buscar Ref, Cliente, Analista..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-white border border-slate-300 text-slate-900 pl-8 pr-3 py-1.5 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Vendedor:</label>
            <select
              value={filterVendedor}
              onChange={(e) => setFilterVendedor(e.target.value)}
              className="w-full bg-white border border-slate-300 text-slate-900 px-3 py-1.5 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
            >
              <option value="TODOS">Todos los Vendedores</option>
              {vendedoresList.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Banco / Cuenta:</label>
            <select
              value={filterBanco}
              onChange={(e) => setFilterBanco(e.target.value)}
              className="w-full bg-white border border-slate-300 text-slate-900 px-3 py-1.5 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
            >
              <option value="TODOS">Todos los Bancos</option>
              {BANCOS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Tipo de Impacto:</label>
            <select
              value={filterImpacto}
              onChange={(e) => setFilterImpacto(e.target.value)}
              className="w-full bg-white border border-slate-300 text-slate-900 px-3 py-1.5 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
            >
              <option value="TODOS">Todos los Tipos</option>
              {TIPOS_IMPACTO.map((imp) => (
                <option key={imp} value={imp}>
                  {imp}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Batch Selection Action Bar */}
      {!isReadOnly && selectedIds.length > 0 && (
        <div className="bg-indigo-50 border border-indigo-200 px-4 py-2.5 rounded-xl flex items-center justify-between gap-3 text-xs shadow-xs animate-fadeIn">
          <div className="flex items-center space-x-2 text-indigo-900 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-indigo-600" />
            <span>
              {selectedIds.length} {selectedIds.length === 1 ? 'registro seleccionado' : 'registros seleccionados'}
            </span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setSelectedIds([])}
              className="px-2.5 py-1 text-slate-600 hover:text-slate-800 text-xs font-medium cursor-pointer"
            >
              Deseleccionar todos
            </button>
            <button
              onClick={() => setShowDeleteBatchModal(true)}
              className="bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 shadow-xs cursor-pointer transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eliminar Seleccionados ({selectedIds.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Records Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-700">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                {!isReadOnly && (
                  <th className="px-3 py-3 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={filteredRecords.length > 0 && selectedIds.length === filteredRecords.length}
                      onChange={handleSelectAll}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      title="Seleccionar todos"
                    />
                  </th>
                )}
                <th className="px-3.5 py-3">Analista (Auto)</th>
                <th className="px-3.5 py-3">Fecha</th>
                <th className="px-3.5 py-3">Vendedor / Zona</th>
                <th className="px-3.5 py-3">Banco / Cuenta</th>
                <th className="px-3.5 py-3">REF</th>
                <th className="px-3.5 py-3">Cliente</th>
                <th className="px-3.5 py-3 text-right">Monto Bs.</th>
                <th className="px-3.5 py-3 text-right">Monto $</th>
                <th className="px-3.5 py-3">Tipo Impacto</th>
                {!isReadOnly && <th className="px-3.5 py-3 text-center">Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td
                    colSpan={isReadOnly ? 9 : 11}
                    className="px-4 py-12 text-center text-slate-500 font-medium"
                  >
                    <div className="max-w-md mx-auto space-y-3">
                      <div className="text-3xl">📅</div>
                      <p className="text-sm font-semibold text-slate-800">
                        {filterDate !== 'TODAS'
                          ? `No hay registros cargados para el día ${filterDate}`
                          : 'No se encontraron registros de cobranza con los filtros actuales'}
                      </p>
                      {records.length > 0 && filterDate !== 'TODAS' && (
                        <div className="space-y-2 text-xs">
                          <p className="text-slate-600">
                            Hay <strong>{records.length} registros</strong> disponibles en otras fechas del sistema.
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                            <button
                              onClick={() => setFilterDate('TODAS')}
                              className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-3 py-1.5 rounded-lg shadow-xs cursor-pointer transition-colors"
                            >
                              📋 Ver Todo el Histórico ({records.length})
                            </button>
                            {availableDatesWithCounts.slice(0, 4).map(({ date, count }) => (
                              <button
                                key={date}
                                onClick={() => {
                                  setFilterDate(date);
                                  setSelectedDate(date);
                                }}
                                className="bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 cursor-pointer transition-colors"
                              >
                                Ir a {date} ({count})
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r) => {
                  const isSelected = selectedIds.includes(r.id);
                  return (
                    <tr
                      key={r.id}
                      className={`transition-colors ${
                        isSelected ? 'bg-indigo-50/50' : 'hover:bg-slate-50/80'
                      }`}
                    >
                      {!isReadOnly && (
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleSelectRecord(r.id)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                          />
                        </td>
                      )}
                      <td className="px-3.5 py-3 font-semibold text-slate-900">{r.analista}</td>
                      <td className="px-3.5 py-3 font-mono">
                        <div className="font-bold text-slate-900">{r.fecha}</div>
                        {r.tasa > 0 && (
                          <div className="text-[10px] text-emerald-700 font-semibold">
                            Tasa: Bs. {r.tasa.toFixed(2)}
                          </div>
                        )}
                        {filterDate && r.fecha !== filterDate && (
                          <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-amber-100 text-amber-800 border border-amber-300">
                            🗓️ Otra Fecha
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-bold text-slate-900">{r.vendedor}</div>
                        <div className="text-[10px] text-slate-500">{r.zona}</div>
                      </td>
                      <td className="px-3.5 py-3 font-medium text-slate-800">{r.banco}</td>
                      <td className="px-3.5 py-3 font-mono text-indigo-600 font-bold">{r.ref}</td>
                      <td
                        className="px-3.5 py-3 max-w-[160px] truncate font-medium text-slate-800"
                        title={r.cliente}
                      >
                        {r.cliente}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono text-slate-600">
                        {formatCurrencyBs(r.montoBs)}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono font-bold text-emerald-600">
                        {formatCurrencyUSD(r.montoUSD)}
                      </td>
                      <td className="px-3.5 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                            r.impacto === 'Ingreso Banco Hoy'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : r.impacto === 'Ingreso Fecha Anterior / Extemporáneo'
                              ? 'bg-purple-50 text-purple-700 border border-purple-200'
                              : r.impacto === 'Cruce de Cuentas'
                              ? 'bg-amber-50 text-amber-700 border border-amber-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {r.impacto}
                        </span>
                      </td>
                      {!isReadOnly && (
                        <td className="px-3.5 py-3 text-center space-x-1">
                          <button
                            onClick={() => handleOpenEditModal(r)}
                            className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md transition-colors cursor-pointer"
                            title="Editar Registro"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setRecordToDelete(r)}
                            className="p-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-md transition-colors cursor-pointer border border-rose-200"
                            title="Eliminar Registro"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Form for Add/Edit Daily Record */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto text-slate-900">
            <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
              <ReceiptText className="w-5 h-5 text-indigo-600" />
              {editingRecord ? 'Editar Registro de Cobro' : 'Nuevo Registro de Cobro (Bajada)'}
            </h3>

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Analista auto-imputed banner */}
              <div className="bg-indigo-50/60 border border-indigo-100 p-3 rounded-xl flex items-center justify-between text-xs">
                <div>
                  <span className="text-slate-600 font-medium">Analista Imputable: </span>
                  <strong className="text-indigo-700 font-semibold">{currentUser.name}</strong>
                  <span className="text-[10px] text-slate-500 ml-2">
                    (Inmutable según perfil activo)
                  </span>
                </div>
                <div className="text-slate-600 font-medium">
                  Tasa Aplicada: <strong className="text-emerald-700 font-mono">Bs. {formData.tasa}</strong>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Fecha de Registro / Cobro:</label>
                  <input
                    type="date"
                    required
                    value={formData.fecha}
                    onChange={(e) => {
                      const newDate = e.target.value;
                      const newRate = getRateForDate(newDate);
                      setFormData({ ...formData, fecha: newDate, tasa: newRate });
                    }}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Vendedor:</label>
                  <select
                    value={formData.vendedor}
                    onChange={(e) => {
                      const vend = e.target.value as Vendedor;
                      const allowedZonas = vendedorZonasMap[vend] || zonasList;
                      setFormData({
                        ...formData,
                        vendedor: vend,
                        zona: allowedZonas[0] || formData.zona,
                      });
                    }}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
                  >
                    {vendedoresList.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Zona Comercial:</label>
                  <select
                    value={formData.zona}
                    onChange={(e) => setFormData({ ...formData, zona: e.target.value as Zona })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
                  >
                    {(vendedorZonasMap[formData.vendedor] || zonasList).map((z) => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Banco / Cuenta Destino:</label>
                  <select
                    value={formData.banco}
                    onChange={(e) => setFormData({ ...formData, banco: e.target.value as Banco })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
                  >
                    {BANCOS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Unidad / Tienda (opcional):</label>
                  <select
                    value={formData.tienda}
                    onChange={(e) => setFormData({ ...formData, tienda: e.target.value as Tienda })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
                  >
                    {TIENDAS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Número de Referencia Bancaria / Doc:
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="ej. 849201"
                    value={formData.ref}
                    onChange={(e) => setFormData({ ...formData, ref: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 font-mono text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">Cliente / Razón Social:</label>
                  <input
                    type="text"
                    required
                    placeholder="ej. Comercial La Andina C.A."
                    value={formData.cliente}
                    onChange={(e) => setFormData({ ...formData, cliente: e.target.value })}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
                  />
                </div>
              </div>

              {/* Amounts & Conversion */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <label className="block font-semibold text-slate-800 mb-1">
                    Monto en Bolívares (Bs.):
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formData.montoBs || ''}
                    onChange={(e) => handleBsChange(parseFloat(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 font-mono text-slate-900 font-bold focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-emerald-700 mb-1">
                    Monto en Dólares ($ USD):
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={formData.montoUSD || ''}
                    onChange={(e) => handleUSDChange(parseFloat(e.target.value) || 0)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 font-mono text-emerald-700 font-bold focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tipo de Impacto / Origen del Pago (Obligatorio para Conciliación):
                </label>
                <select
                  value={formData.impacto}
                  onChange={(e) =>
                    setFormData({ ...formData, impacto: e.target.value as TipoImpacto })
                  }
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
                >
                  <option value="Ingreso Banco Hoy">
                    1. Ingreso Banco Hoy (Dinero disponible en banco en fecha actual)
                  </option>
                  <option value="Ingreso Fecha Anterior / Extemporáneo">
                    2. Ingreso Fecha Anterior / Extemporáneo (Abona a cartera, no afecta banco hoy)
                  </option>
                  <option value="Cruce de Cuentas">
                    3. Cruce de Cuentas (Ajuste operativo entre cuentas, sin entrada de efectivo)
                  </option>
                  <option value="Retención (IVA / ISLR)">
                    4. Retención (IVA / ISLR) (Soportes tributarios, bajan cartera sin flujo bancario)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notas / Observaciones:</label>
                <input
                  type="text"
                  placeholder="Observaciones adicionales..."
                  value={formData.notas}
                  onChange={(e) => setFormData({ ...formData, notas: e.target.value })}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 shadow-xs"
                />
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs cursor-pointer"
                >
                  {editingRecord ? 'Actualizar Registro' : 'Guardar Bajada de Cuenta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal para Importación Masiva desde Excel */}
      <ImportExcelModal
        isOpen={showImportModal}
        onClose={() => setShowImportModal(false)}
        selectedDate={selectedDate}
        currentRate={currentRate}
        exchangeRates={exchangeRates}
        setRateForDate={setRateForDate}
        vendedoresList={vendedoresList}
        zonasList={zonasList}
        vendedorZonasMap={vendedorZonasMap}
        currentUser={currentUser}
        isReadOnly={isReadOnly}
        addMultipleRecords={addMultipleRecords}
        onSuccessNavigate={(importedDates) => {
          if (importedDates.length === 1) {
            setFilterDate(importedDates[0]);
            setSelectedDate(importedDates[0]);
          } else if (importedDates.length > 1) {
            setFilterDate('TODAS');
          }
        }}
      />

      {/* Modal: Confirm Single Delete */}
      {recordToDelete && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-slate-900">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-3 bg-rose-100 rounded-xl">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Confirmar Eliminación</h3>
                <p className="text-xs text-slate-500">Esta acción removerá el registro del sistema</p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-xl space-y-1.5 text-xs text-slate-700 font-medium">
              <p>
                <span className="text-slate-500">Cliente:</span>{' '}
                <strong className="text-slate-900 font-semibold">{recordToDelete.cliente}</strong>
              </p>
              <p>
                <span className="text-slate-500">Referencia:</span>{' '}
                <strong className="font-mono text-indigo-600 font-bold">{recordToDelete.ref}</strong> ({recordToDelete.banco})
              </p>
              <p>
                <span className="text-slate-500">Monto:</span>{' '}
                <strong className="font-mono text-emerald-600 font-bold">${recordToDelete.montoUSD} USD</strong>{' '}
                <span className="text-slate-400">(Bs. {recordToDelete.montoBs})</span>
              </p>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setRecordToDelete(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSingle}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-4 py-2 rounded-xl text-xs transition-colors cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sí, Eliminar Registro</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Batch Delete */}
      {showDeleteBatchModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-slate-900">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-3 bg-rose-100 rounded-xl">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Eliminar Registros Seleccionados</h3>
                <p className="text-xs text-slate-500">Acción masiva de eliminación</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              ¿Está seguro de eliminar los <strong className="text-rose-600 font-bold">{selectedIds.length} registros</strong> seleccionados?
              Los totales del dashboard y reportes consolidados se recalcularán automáticamente.
            </p>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setShowDeleteBatchModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteBatch}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-4 py-2 rounded-xl text-xs transition-colors cursor-pointer shadow-xs flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Sí, Eliminar {selectedIds.length} Registros</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Clear All Records (Vaciar Todo con Clave) */}
      {showClearAllModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-slate-900">
            <div className="flex items-center gap-3 text-rose-600">
              <div className="p-3 bg-rose-100 rounded-xl">
                <KeyRound className="w-6 h-6 text-rose-600" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Vaciar Todos los Registros</h3>
                <p className="text-xs text-slate-500">Se requiere clave de seguridad administradora</p>
              </div>
            </div>

            <div className="bg-rose-50 border border-rose-200 p-3.5 rounded-xl text-xs text-rose-900 space-y-1.5">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>¿Desea eliminar los {records.length} registros almacenados?</span>
              </p>
              <p className="text-rose-700 leading-relaxed text-[11px]">
                Esta acción vaciará el sistema y dejará los tableros y reportes en <strong>$0.00</strong>. Para autorizar esta operación crítica, introduzca la clave de seguridad de administración.
              </p>
            </div>

            <form onSubmit={handleConfirmClearAll} className="space-y-3 pt-1">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center justify-between">
                  <span>Clave de Seguridad Administradora:</span>
                  <span className="text-[10px] font-normal text-slate-400">(Clave por defecto: fv2026 o 1234)</span>
                </label>
                <div className="relative">
                  <input
                    type={showClearPassword ? 'text' : 'password'}
                    value={clearPasswordInput}
                    onChange={(e) => {
                      setClearPasswordInput(e.target.value);
                      setClearPasswordError(null);
                    }}
                    placeholder="Ingrese la clave..."
                    className={`w-full px-3.5 py-2.5 rounded-xl border font-mono text-xs focus:outline-hidden transition-all pr-10 ${
                      clearPasswordError
                        ? 'border-rose-400 bg-rose-50/50 text-rose-900 focus:ring-2 focus:ring-rose-400'
                        : 'border-slate-300 bg-slate-50 text-slate-900 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-200'
                    }`}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowClearPassword(!showClearPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                    title={showClearPassword ? 'Ocultar clave' : 'Mostrar clave'}
                  >
                    {showClearPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {clearPasswordError && (
                  <p className="text-[11px] font-bold text-rose-600 mt-1.5 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{clearPasswordError}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setShowClearAllModal(false);
                    setClearPasswordInput('');
                    setClearPasswordError(null);
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-rose-600 hover:bg-rose-700 text-white font-bold px-4 py-2 rounded-xl text-xs transition-colors cursor-pointer shadow-xs flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirmar y Vaciar Todo</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Change Exchange Rate */}
      {showRateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-xl text-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <DollarSign className="w-5 h-5 text-emerald-600" />
                <span>Cambiar Tasa Oficial ({filterDate})</span>
              </h3>
              <button
                onClick={() => setShowRateModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">Tasa de Cambio (Bs / USD):</label>
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-300 rounded-xl px-3 py-2">
                <span className="font-bold text-slate-600 text-xs">Bs.</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  className="w-full bg-transparent font-mono font-bold text-slate-900 text-sm focus:outline-hidden"
                  placeholder="ej. 68.50"
                  autoFocus
                />
                <span className="text-slate-400 text-xs font-semibold">/ $</span>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setShowRateModal(false)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveRate}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold px-4 py-2 rounded-xl text-xs transition-colors cursor-pointer shadow-xs"
              >
                Guardar Tasa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
