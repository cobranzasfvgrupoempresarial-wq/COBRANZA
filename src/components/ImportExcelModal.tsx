import React, { useState, useMemo, useEffect, useCallback } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  Upload,
  FileSpreadsheet,
  Download,
  AlertCircle,
  CheckCircle,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  DollarSign,
  Layers,
  Sparkles,
  Zap,
  Check,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { DailyRecord, TipoImpacto, Vendedor, Zona, Tienda, Banco, User } from '../types';
import { TIENDAS, BANCOS, round2 } from '../lib/constants';
import { saveBatchRecordsRealtime } from '../lib/firebase';

interface ImportExcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDate: string;
  currentRate: number;
  exchangeRates: Record<string, number>;
  setRateForDate: (dateStr: string, rate: number) => void;
  vendedoresList: Vendedor[];
  zonasList: Zona[];
  vendedorZonasMap: Record<Vendedor, Zona[]>;
  currentUser: User;
  isReadOnly: boolean;
  addMultipleRecords: (records: Omit<DailyRecord, 'id' | 'createdAt'>[]) => {
    added: number;
    skipped: number;
    skippedRecords?: any[];
  };
  onSuccessNavigate?: (importedDates: string[]) => void;
}

// Clean string for fuzzy key comparison
const cleanHeaderKey = (k: any): string => {
  if (k === undefined || k === null) return '';
  return String(k)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
};

// Robust Excel date parsing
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
        const yyyy = String(parsed.y);
        const mm = String(parsed.m).padStart(2, '0');
        const dd = String(parsed.d).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
      }
    } catch {
      // fallback to string parsing
    }
  }

  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }

  const matchDMY = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})$/);
  if (matchDMY) {
    const day = matchDMY[1].padStart(2, '0');
    const month = matchDMY[2].padStart(2, '0');
    const year = matchDMY[3].length === 2 ? `20${matchDMY[3]}` : matchDMY[3];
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

// Robust number parsing
const parseExcelNumber = (val: any): number => {
  if (val === undefined || val === null || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;

  let str = String(val)
    .replace(/[$Bs\s]/gi, '')
    .replace(/[^\d.,\-+]/g, '')
    .trim();
  if (!str) return 0;

  if (str.includes(',') && str.includes('.')) {
    if (str.indexOf('.') < str.indexOf(',')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (str.includes(',')) {
    str = str.replace(',', '.');
  }

  const n = parseFloat(str);
  return isNaN(n) ? 0 : n;
};

// Key lookup helper
const getRowValue = (row: any, keywords: string[]): any => {
  if (!row || typeof row !== 'object') return undefined;

  for (const kw of keywords) {
    if (row[kw] !== undefined && row[kw] !== null && String(row[kw]).trim() !== '') {
      return row[kw];
    }
  }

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

// Key lookup excluding substrings
const getRowValueExcluding = (row: any, keywords: string[], excludeSubstrings: string[]): any => {
  if (!row || typeof row !== 'object') return undefined;

  const rowKeys = Object.keys(row);
  const cleanedKeywords = keywords.map(cleanHeaderKey);
  const cleanedExcludes = excludeSubstrings.map(cleanHeaderKey);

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

// Normalizes vendor and zone based on master data
const normalizeVendorAndZone = (
  rawVendor: string,
  rawZone: string,
  vendedorZonasMap: Record<Vendedor, Zona[]>
): { vendedor: Vendedor; zona: Zona } => {
  const cleanV = (rawVendor || '').toLowerCase().trim();
  const cleanZ = (rawZone || '').toLowerCase().trim();

  let matchedVendedor: Vendedor = 'FV';
  if (cleanV.includes('kevin')) matchedVendedor = 'Kevin';
  else if (cleanV.includes('gregory') || cleanV.includes('gregor')) matchedVendedor = 'Gregory';
  else if (cleanV.includes('luis') || cleanV.includes('vallez')) matchedVendedor = 'Luis Vallez';
  else if (cleanV.includes('yoel')) matchedVendedor = 'Yoel';
  else if (cleanV.includes('gustavo')) matchedVendedor = 'Gustavo';
  else if (cleanV.includes('fv') || cleanV.includes('oficina') || cleanV.includes('sede') || cleanV.includes('tienda')) matchedVendedor = 'FV';

  let matchedZona: Zona = 'FV';
  if (cleanZ.includes('bocono') || cleanZ.includes('boconó')) matchedZona = 'Boconó';
  else if (cleanZ.includes('puerta')) matchedZona = 'La Puerta';
  else if (cleanZ.includes('valera')) matchedZona = 'Valera';
  else if (cleanZ.includes('trujillo')) matchedZona = 'Trujillo';
  else if (cleanZ.includes('acarigua')) matchedZona = 'Acarigua';
  else if (cleanZ.includes('turen') || cleanZ.includes('turén')) matchedZona = 'Turén';
  else if (cleanZ.includes('guanare')) matchedZona = 'Guanare';
  else if (cleanZ.includes('barinas')) matchedZona = 'Barinas';
  else if (cleanZ.includes('fv') || cleanZ.includes('oficina')) matchedZona = 'FV';
  else {
    const validZones = vendedorZonasMap[matchedVendedor] || [];
    matchedZona = validZones.length > 0 ? validZones[0] : 'Boconó';
  }

  if (matchedVendedor === 'FV' && matchedZona !== 'FV') {
    if (matchedZona === 'Boconó' || matchedZona === 'La Puerta') matchedVendedor = 'Kevin';
    else if (matchedZona === 'Acarigua' || matchedZona === 'Turén') matchedVendedor = 'Gregory';
    else if (matchedZona === 'Guanare') matchedVendedor = 'Luis Vallez';
    else if (matchedZona === 'Barinas') matchedVendedor = 'Yoel';
    else if (matchedZona === 'Valera' || matchedZona === 'Trujillo') matchedVendedor = 'Gustavo';
  }

  return { vendedor: matchedVendedor, zona: matchedZona };
};

export const ImportExcelModal: React.FC<ImportExcelModalProps> = ({
  isOpen,
  onClose,
  selectedDate,
  currentRate,
  exchangeRates,
  setRateForDate,
  vendedorZonasMap,
  currentUser,
  isReadOnly,
  addMultipleRecords,
  onSuccessNavigate,
}) => {
  const [assignToSelectedDate, setAssignToSelectedDate] = useState<boolean>(true);
  const [rawExcelData, setRawExcelData] = useState<any[]>([]);
  const [parsedExcelRows, setParsedExcelRows] = useState<
    (Omit<DailyRecord, 'id' | 'createdAt'> & { fechaTransaccion?: string })[]
  >([]);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<{ added: number; skipped: number; skippedRecords?: any[] } | null>(null);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [processProgress, setProcessProgress] = useState<string>('');

  // Normalizer callback
  const normalizeExcelRows = useCallback(
    (rawData: any[]) => {
      if (!Array.isArray(rawData)) return [];

      console.log(`[Excel Normalizer] Iniciando normalización de ${rawData.length} filas brutas...`);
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

        // Skip total / summary rows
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

        // Date extraction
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
        const reportFecha = assignToSelectedDate ? selectedDate : rowFecha;

        // Vendor & Zone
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

        // Tienda
        const tiendaRaw = String(
          getRowValue(row, ['Tienda', 'TIENDA', 'tienda', 'Sucursal', 'SUCURSAL', 'sucursal', 'Sede', 'SEDE', 'Almacen', 'ALMACEN']) || 'NINGUNA'
        ).trim();
        const tienda = TIENDAS.find((t) => t.toLowerCase().trim() === tiendaRaw.toLowerCase().trim()) || (tiendaRaw || 'NINGUNA');

        // Banco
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

        let banco: Banco = 'Venezuela 0098';
        const cleanB = bancoRaw.toLowerCase();
        if (cleanB.includes('0098') || (cleanB.includes('venezuela') && !cleanB.includes('6658'))) {
          banco = 'Venezuela 0098';
        } else if (cleanB.includes('6658') || cleanB.includes('venezuela 2')) {
          banco = 'Venezuela 6658';
        } else if (cleanB.includes('banesco')) {
          banco = 'Banesco 9934';
        } else if (cleanB.includes('mercantil')) {
          banco = 'Mercantil 7268';
        } else if (cleanB.includes('provincial') || cleanB.includes('bbva')) {
          banco = 'Provincial 1308';
        } else if (cleanB.includes('custodia') || cleanB.includes('efectivo') || cleanB.includes('cash')) {
          banco = 'Custodia USD';
        } else if (cleanB.includes('dolares') || cleanB.includes('dólares') || cleanB.includes('cuenta verde') || cleanB.includes('custodia banesco')) {
          banco = 'Custodia Banesco';
        }

        // Reference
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

        // Tasa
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

        // Amounts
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

        if (montoBs === 0 && montoUSD === 0 && (!refRaw || refRaw === '')) {
          return;
        }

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
          activeRate = 70;
        }

        if (montoBs > 0 && montoUSD > 0) {
          montoBs = round2(montoBs);
          montoUSD = round2(montoUSD);
        } else if (montoBs > 0 && montoUSD === 0 && activeRate > 0) {
          montoUSD = round2(montoBs / activeRate);
        } else if (montoUSD > 0 && montoBs === 0 && activeRate > 0) {
          montoBs = round2(montoUSD * activeRate);
        }

        const impactoRaw = String(
          getRowValue(row, ['Impacto', 'IMPACTO', 'impacto', 'Tipo Impacto', 'Origen', 'ORIGEN', 'Tipo', 'TIPO']) || ''
        ).trim();

        let impacto: TipoImpacto = 'Ingreso Banco Hoy';
        if (impactoRaw.toLowerCase().includes('anterior') || impactoRaw.toLowerCase().includes('dias anteriores')) {
          impacto = 'Cobro Dias Anteriores';
        }

        let notas = String(
          getRowValue(row, ['Notas', 'NOTAS', 'notas', 'Observaciones', 'OBSERVACIONES', 'observaciones', 'Detalle', 'DETALLE', 'detalle', 'Concepto', 'CONCEPTOS', 'Comentarios', 'COMENTARIOS']) || ''
        ).trim();

        if (rowFecha !== selectedDate && assignToSelectedDate && !notas.includes(rowFecha)) {
          notas = `[Fecha Origen: ${rowFecha}] ${notas}`.trim();
        }

        results.push({
          fecha: reportFecha,
          fechaTransaccion: rowFecha,
          tasa: activeRate,
          vendedor: normVZ.vendedor,
          zona: normVZ.zona,
          tienda,
          banco,
          ref,
          cliente,
          montoBs,
          montoUSD,
          impacto,
          notas,
          analista: currentUser.name,
        });
      });

      console.log(`[Excel Normalizer] Procesadas ${results.length} filas válidas de cobro.`);
      return results;
    },
    [assignToSelectedDate, exchangeRates, selectedDate, currentRate, vendedorZonasMap, currentUser.name]
  );

  // Recalculate parsed rows when raw Excel data or system rates change
  useEffect(() => {
    if (rawExcelData.length > 0) {
      const normalized = normalizeExcelRows(rawExcelData);
      setParsedExcelRows(normalized);
    }
  }, [rawExcelData, normalizeExcelRows]);

  // List of distinct dates from parsed records missing a rate
  const missingRateDates = useMemo(() => {
    const datesSet = new Set<string>();
    parsedExcelRows.forEach((r) => {
      const d = r.fechaTransaccion || r.fecha;
      if (d && (!exchangeRates[d] || exchangeRates[d] <= 0)) {
        datesSet.add(d);
      }
    });
    return Array.from(datesSet);
  }, [parsedExcelRows, exchangeRates]);

  // One-click apply rate to all missing dates
  const handleApplyCurrentRateToAll = () => {
    const rateToUse = currentRate > 0 ? currentRate : 70;
    console.log(`[Excel Rate] Aplicando tasa ${rateToUse} a ${missingRateDates.length} fechas faltantes...`);
    missingRateDates.forEach((dateStr) => {
      setRateForDate(dateStr, rateToUse);
    });
  };

  // Download template
  const handleDownloadTemplate = () => {
    const templateData = [
      {
        Fecha: selectedDate,
        Vendedor: 'Kevin',
        Zona: 'Boconó',
        Tienda: 'NINGUNA',
        Banco: 'Venezuela 0098',
        Referencia: '12345678',
        Cliente: 'Abastos y Delicateses El Sol C.A.',
        Monto_Bs: 3425.0,
        Monto_USD: 50.0,
        Tasa: currentRate > 0 ? currentRate : 68.5,
        Impacto: 'Ingreso Banco Hoy',
        Notas: 'Pago parcial de factura #4502',
      },
      {
        Fecha: selectedDate,
        Vendedor: 'Gregory',
        Zona: 'Acarigua',
        Tienda: 'NINGUNA',
        Banco: 'Banesco 9934',
        Referencia: '87654321',
        Cliente: 'Inversiones Los Andes F.P.',
        Monto_Bs: 6850.0,
        Monto_USD: 100.0,
        Tasa: currentRate > 0 ? currentRate : 68.5,
        Impacto: 'Ingreso Banco Hoy',
        Notas: 'Transferencia directa',
      },
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Plantilla Cobranzas');
    XLSX.writeFile(wb, 'Plantilla_Bajadas_Diarias_Cobranzas.xlsx');
  };

  // Process uploaded Excel / CSV File
  const processExcelFile = (file: File) => {
    setImportError(null);
    setImportResult(null);
    setIsProcessing(true);
    setProcessProgress('Leyendo archivo...');

    console.log(`[Excel Load] Archivo seleccionado: ${file.name} (${file.size} bytes, tipo: ${file.type})`);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result as ArrayBuffer;
        if (!buffer) {
          throw new Error('No se pudo leer el buffer del archivo seleccionado.');
        }

        setProcessProgress('Analizando estructura de hojas de cálculo...');
        const data = new Uint8Array(buffer);
        const wb = XLSX.read(data, { type: 'array', cellDates: true });

        if (!wb || !wb.SheetNames || wb.SheetNames.length === 0) {
          throw new Error('El archivo Excel no contiene hojas de cálculo legibles.');
        }

        console.log(`[Excel Load] Hojas encontradas: ${wb.SheetNames.join(', ')}`);

        // Find sheet with maximum rows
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

        let rawData: any[] = XLSX.utils.sheet_to_json(bestSheet, { defval: '' });

        // If headers are __EMPTY, scan 2D matrix for real header row
        if (
          !rawData ||
          rawData.length === 0 ||
          Object.keys(rawData[0] || {}).every((k) => k.startsWith('__EMPTY'))
        ) {
          console.log('[Excel Load] Escaneando matriz 2D para ubicar fila de encabezados...');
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
            console.log(`[Excel Load] Encabezados detectados en la fila ${headerRowIdx + 1}`);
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
          throw new Error('El archivo no contiene filas con datos de cobros.');
        }

        setRawExcelData(rawData);
        const normalized = normalizeExcelRows(rawData);
        setParsedExcelRows(normalized);

        if (normalized.length === 0) {
          throw new Error('No se pudo mapear ninguna fila válida de cobro desde el archivo.');
        }

        console.log(`✅ [Excel Load] Se prepararon ${normalized.length} registros listos para confirmación.`);
      } catch (err: any) {
        console.error('❌ [Excel Error]:', err);
        setImportError(err?.message || 'Error desconocido al procesar el archivo Excel.');
        setParsedExcelRows([]);
        setRawExcelData([]);
      } finally {
        setIsProcessing(false);
        setProcessProgress('');
      }
    };

    reader.onerror = (err) => {
      console.error('FileReader error:', err);
      setImportError('Error de lectura física del archivo.');
      setIsProcessing(false);
      setProcessProgress('');
    };

    reader.readAsArrayBuffer(file);
  };

  // 🚀 CONFIRMACIÓN E IMPORTACIÓN INTEGRAL EN FIRESTORE Y LOCAL
  const handleConfirmExcelImport = async () => {
    if (parsedExcelRows.length === 0) return;

    if (isReadOnly) {
      alert('⚠️ Su perfil actual es de solo lectura. No dispone de permisos para registrar cobros.');
      return;
    }

    setIsProcessing(true);
    setProcessProgress('Guardando registros en Cloud Firestore y base de datos local...');
    setImportError(null);

    try {
      console.log(`⚡ [Excel Confirm] Iniciando proceso de confirmación para ${parsedExcelRows.length} registros...`);

      // 1. Auto-guardar tasas de cambio para fechas sin registrar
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

      // 2. Ejecutar inserción en estado local y Firestore a través de addMultipleRecords
      const res = addMultipleRecords(parsedExcelRows);
      setImportResult(res);

      console.log(`✅ [Excel Confirm] Resultado: ${res.added} añadidos, ${res.skipped} omitidos.`);

      // 3. Obtener fechas distintas
      const distinctImportedDates = Array.from(new Set(parsedExcelRows.map((r) => r.fecha)));
      if (onSuccessNavigate) {
        onSuccessNavigate(distinctImportedDates);
      }

      // 4. Limpiar datos temporales de la vista previa
      setParsedExcelRows([]);
      setRawExcelData([]);
    } catch (err: any) {
      console.error('❌ [Excel Confirm Error]:', err);
      setImportError(`Fallo al confirmar importación: ${err?.message || 'Error de escritura'}`);
    } finally {
      setIsProcessing(false);
      setProcessProgress('');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between shadow-xs">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-white/10 rounded-xl">
              <FileSpreadsheet className="w-6 h-6 text-white" />
            </div>
            <div>
              <h3 className="text-lg font-black tracking-tight flex items-center gap-2">
                <span>Importación Masiva de Cobranzas (Excel / CSV)</span>
                <span className="bg-emerald-500/40 text-emerald-100 text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-400/30">
                  Cloud Sync ☁️
                </span>
              </h3>
              <p className="text-xs text-emerald-100 font-medium">
                Carga y sincroniza automáticamente los cobros del día con todos los dispositivos en tiempo real.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Content */}
        <div className="p-6 space-y-5 overflow-y-auto flex-1 bg-slate-50/50">
          {/* Options & Template Bar */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center space-x-2 text-xs font-semibold text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={assignToSelectedDate}
                  onChange={(e) => setAssignToSelectedDate(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                />
                <span>
                  Asignar registros a la fecha seleccionada ({selectedDate})
                </span>
              </label>
            </div>

            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="text-xs font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3.5 py-1.5 rounded-lg flex items-center space-x-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Descargar Plantilla Excel</span>
            </button>
          </div>

          {/* Upload Dropzone */}
          <div className="border-2 border-dashed border-slate-300 hover:border-emerald-500 hover:bg-emerald-50/20 transition-all rounded-xl p-6 text-center bg-white shadow-2xs relative">
            <input
              type="file"
              accept=".xlsx, .xls, .csv"
              disabled={isProcessing}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) processExcelFile(f);
              }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            <div className="flex flex-col items-center space-y-2 pointer-events-none">
              <div className="p-3 bg-emerald-50 text-emerald-600 rounded-full">
                {isProcessing ? (
                  <Loader2 className="w-8 h-8 animate-spin" />
                ) : (
                  <Upload className="w-8 h-8" />
                )}
              </div>
              <p className="text-sm font-bold text-slate-800">
                {isProcessing ? processProgress || 'Procesando archivo...' : 'Arrastra tu archivo Excel / CSV aquí o haz clic para seleccionarlo'}
              </p>
              <p className="text-xs text-slate-500">
                Formatos compatibles: .xlsx, .xls, .csv (Soporta múltiples columnas de Monto en Bs, USD y Tasa)
              </p>
            </div>
          </div>

          {/* Error Alert */}
          {importError && (
            <div className="bg-rose-50 border-2 border-rose-300 p-4 rounded-xl text-rose-900 text-xs flex items-start space-x-3 shadow-2xs animate-fadeIn">
              <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold text-sm block">Error al procesar archivo</span>
                <p className="text-rose-800 leading-relaxed font-medium">{importError}</p>
              </div>
            </div>
          )}

          {/* Missing Rate Dates Alert Banner */}
          {missingRateDates.length > 0 && (
            <div className="bg-amber-50 border-2 border-amber-300 p-4 rounded-xl text-amber-900 text-xs space-y-3 shadow-xs animate-fadeIn">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-extrabold text-amber-900 text-sm">
                  <AlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0" />
                  <span>⚠️ Se requiere Tasa de Cambio para {missingRateDates.length} fecha(s)</span>
                </div>
                <button
                  type="button"
                  onClick={handleApplyCurrentRateToAll}
                  className="bg-amber-600 hover:bg-amber-700 text-white font-bold px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer transition-all self-start sm:self-auto"
                >
                  <Zap className="w-3.5 h-3.5 fill-amber-200" />
                  <span>Aplicar Tasa Actual (Bs. {(currentRate > 0 ? currentRate : 70).toFixed(2)}) a Todas</span>
                </button>
              </div>
              <p className="text-amber-800 leading-relaxed">
                El archivo contiene cobros con fechas que no tienen una tasa oficial registrada. Ingrese la tasa correspondiente para calcular automáticamente los montos en Dólares ($):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {missingRateDates.map((dateStr) => (
                  <div key={dateStr} className="bg-white p-3 rounded-lg border border-amber-200 flex items-center justify-between shadow-2xs">
                    <span className="font-bold text-amber-900">{dateStr}:</span>
                    <div className="flex items-center space-x-1.5">
                      <span className="text-slate-500 font-bold">Bs.</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        placeholder={currentRate > 0 ? currentRate.toFixed(2) : '70.00'}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (!isNaN(val) && val > 0) {
                            setRateForDate(dateStr, val);
                          }
                        }}
                        className="w-24 px-2 py-1 text-xs border border-amber-300 rounded font-bold text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-amber-500 text-right"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Success Result Alert */}
          {importResult && (
            <div className="bg-emerald-50 border-2 border-emerald-300 p-5 rounded-xl text-emerald-900 text-xs space-y-3 shadow-xs animate-fadeIn">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-extrabold text-sm text-emerald-800">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span>¡Importación Procesada y Sincronizada Exitosamente!</span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3.5 py-1.5 rounded-lg text-xs shadow-xs cursor-pointer transition-colors flex items-center gap-1"
                >
                  <span>👀 Ver Registros en la Tabla</span>
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-emerald-800 leading-relaxed font-medium">
                Se han agregado satisfactoriamente <strong>{importResult.added}</strong> registro(s) de cobro al sistema y a Cloud Firestore.
                {importResult.skipped > 0 && (
                  <span>
                    {' '}Se omitieron <strong>{importResult.skipped}</strong> registro(s) por coincidencia previa exacta.
                  </span>
                )}
              </p>
              {importResult.skippedRecords && importResult.skippedRecords.length > 0 && (
                <div className="mt-2 bg-white border border-emerald-200 rounded-lg p-2.5 space-y-1 text-slate-700">
                  <span className="font-bold text-[11px] text-amber-800 block">
                    📋 Registro(s) omitido(s) por duplicado:
                  </span>
                  <div className="max-h-24 overflow-y-auto space-y-1 text-[11px]">
                    {importResult.skippedRecords.map((s: any, idx: number) => (
                      <div key={idx} className="flex items-center justify-between border-b border-slate-100 pb-0.5">
                        <span>Ref: {s.ref} - {s.cliente} ({s.banco})</span>
                        <span className="font-mono text-slate-500">Bs. {s.montoBs.toFixed(2)} / ${s.montoUSD.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Preview Table */}
          {parsedExcelRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-2">
                  <span>Vista Previa ({parsedExcelRows.length} filas válidas detectadas)</span>
                  <span className="bg-emerald-100 text-emerald-800 text-[10px] px-2 py-0.5 rounded-full font-bold">
                    Listo para Guardar
                  </span>
                </h4>
                <span className="text-[11px] text-slate-500 font-medium">
                  Total USD: ${parsedExcelRows.reduce((acc, r) => acc + r.montoUSD, 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs max-h-72 overflow-y-auto bg-white">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-100/80 sticky top-0 text-[10px] font-bold text-slate-600 uppercase border-b border-slate-200">
                    <tr>
                      <th className="p-2">Fecha</th>
                      <th className="p-2">Vendedor</th>
                      <th className="p-2">Zona</th>
                      <th className="p-2">Banco</th>
                      <th className="p-2">Referencia</th>
                      <th className="p-2">Cliente</th>
                      <th className="p-2 text-right">Monto Bs</th>
                      <th className="p-2 text-right">Tasa</th>
                      <th className="p-2 text-right">Monto $</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {parsedExcelRows.map((r, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80">
                        <td className="p-2 font-medium text-slate-700 whitespace-nowrap">{r.fecha}</td>
                        <td className="p-2 font-bold text-slate-800">{r.vendedor}</td>
                        <td className="p-2 text-slate-600">{r.zona}</td>
                        <td className="p-2 text-slate-600 whitespace-nowrap">{r.banco}</td>
                        <td className="p-2 font-mono text-[11px] text-slate-700">{r.ref}</td>
                        <td className="p-2 font-medium text-slate-800 max-w-[150px] truncate" title={r.cliente}>{r.cliente}</td>
                        <td className="p-2 text-right font-mono text-slate-600">Bs. {r.montoBs.toFixed(2)}</td>
                        <td className="p-2 text-right font-mono text-slate-500">{r.tasa.toFixed(2)}</td>
                        <td className="p-2 text-right font-mono font-bold text-emerald-700">${r.montoUSD.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-white border-t border-slate-200 flex items-center justify-between">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            Cerrar
          </button>

          <div className="flex items-center space-x-3">
            {parsedExcelRows.length > 0 && (
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleConfirmExcelImport}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-5 py-2.5 rounded-lg text-xs flex items-center space-x-2 transition-colors shadow-xs cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Guardando en la Nube...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4" />
                    <span>Confirmar e Importar {parsedExcelRows.length} Registros</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
