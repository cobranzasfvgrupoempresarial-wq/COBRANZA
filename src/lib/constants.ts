import { Vendedor, Zona, Tienda, Banco, TipoImpacto, User, DailyRecord, DailyExchangeRate } from '../types';

export const VENDEDORES: Vendedor[] = [
  'Kevin',
  'Gregory',
  'Luis Vallez',
  'Yoel',
  'Luis Ramirez',
  'Alejandro',
  'FV',
  'Gustavo',
];

export const ZONAS: Zona[] = [
  'Boconó',
  'Yaracuy',
  'Sabaneta',
  'La Puerta',
  'Acarigua',
  'Turén',
  'San Carlos',
  'Río Acarigua',
  'Guanare',
  'Barinas',
  'San Rafael',
  'Valera',
  'Kevin Personal',
  'Cuentas Claves',
  'FV',
];

export const TIENDAS: Tienda[] = ['BODEGON', 'FARMACIA', 'ESPIGA', 'NINGUNA'];

export const BANCOS: Banco[] = [
  'Venezuela 0098',
  'Venezuela 7538',
  'Venezuela 7525',
  'Vzla 4863',
  'Banesco 4371',
  'Banesco 2181',
  'Banesco 2713',
  'Banesco 2761',
  'Banesco 9282',
  'Banesco 2155',
  'Banesco 0166',
  'Banesco 9107',
  'Prov 1049',
  'Prov 3902',
  'Prov 0163',
  'Bnc 3735',
  'Banplus 4752',
  'Banplus 6005',
  'Bancamiga',
  'Plaza',
];

export const TIPOS_IMPACTO: TipoImpacto[] = [
  'Ingreso Banco Hoy',
  'Ingreso Fecha Anterior / Extemporáneo',
  'Cruce de Cuentas',
  'Retención (IVA / ISLR)',
];

export const LOCAL_STORAGE_USERS = 'cobranzas_fv_users_v2';
export const LOCAL_STORAGE_RECORDS = 'cobranzas_fv_records_v2';
export const LOCAL_STORAGE_RATES = 'cobranzas_fv_rates_v2';
export const LOCAL_STORAGE_ROUTES = 'cobranzas_fv_routes_v2';
export const LOCAL_STORAGE_PROJECTIONS = 'cobranzas_fv_projections_v2';
export const LOCAL_STORAGE_VENDEDORES = 'cobranzas_fv_vendedores_v2';
export const LOCAL_STORAGE_ZONAS = 'cobranzas_fv_zonas_v2';
export const LOCAL_STORAGE_VENDEDOR_ZONAS_MAP = 'cobranzas_fv_vendedor_zonas_map_v2';
export const LOCAL_STORAGE_SHEETS_WEBHOOK = 'cobranzas_fv_sheets_webhook_url_v1';
export const LOCAL_STORAGE_PORTFOLIO = 'cobranzas_fv_portfolio_details_v1';

// Mapping default zones to vendors
export const VENDEDOR_ZONAS_MAP: Record<Vendedor, Zona[]> = {
  Kevin: ['San Rafael', 'Barinas', 'Kevin Personal'],
  Gregory: ['Acarigua', 'Turén', 'Río Acarigua', 'Yaracuy'],
  'Luis Vallez': ['Guanare', 'Boconó'],
  Yoel: ['Barinas'],
  'Luis Ramirez': ['San Carlos'],
  Alejandro: ['Sabaneta', 'Valera', 'Cuentas Claves'],
  FV: ['FV'],
  Gustavo: ['Boconó', 'Valera'],
};

// Robust Normalizer for Vendor and Zone strings from Excel / Manual inputs
export function normalizeVendorAndZone(
  rawVendor: string,
  rawZona: string,
  customVendedorZonasMap?: Record<string, string[]>
): { vendedor: Vendedor; zona: Zona } {
  const mapToUse = customVendedorZonasMap || VENDEDOR_ZONAS_MAP;

  let vClean = (rawVendor || '').trim();
  let zClean = (rawZona || '').trim();

  // If vendor column contained "PERSONAL" or "PERS", that's actually the zone name!
  if (vClean.toUpperCase() === 'PERSONAL' || vClean.toUpperCase() === 'PERS') {
    zClean = 'Kevin Personal';
    vClean = 'Kevin';
  }

  // 1. Direct or fuzzy Vendor match
  let matchedVendor: Vendedor | null = null;
  const vLower = vClean.toLowerCase();

  if (vLower.includes('gregory') || vLower.includes('gregori') || vLower.includes('gregor')) {
    matchedVendor = 'Gregory';
  } else if (vLower.includes('vallez') || vLower.includes('vales') || vLower === 'luis v') {
    matchedVendor = 'Luis Vallez';
  } else if (vLower.includes('ramirez') || vLower.includes('ramires') || vLower === 'luis r') {
    matchedVendor = 'Luis Ramirez';
  } else if (vLower.includes('kevin') || vLower.includes('kev')) {
    matchedVendor = 'Kevin';
  } else if (vLower.includes('yoel') || vLower.includes('joel')) {
    matchedVendor = 'Yoel';
  } else if (vLower.includes('alejandro') || vLower.includes('ale')) {
    matchedVendor = 'Alejandro';
  } else if (vLower.includes('gustavo') || vLower.includes('gus')) {
    matchedVendor = 'Gustavo';
  } else if (vLower === 'fv' || vLower.includes('tienda') || vLower.includes('bodegon') || vLower.includes('farmacia') || vLower.includes('espiga')) {
    matchedVendor = 'FV';
  }

  if (!matchedVendor) {
    for (const v of VENDEDORES) {
      if (v.toLowerCase() === vLower) {
        matchedVendor = v;
        break;
      }
    }
  }

  // 2. Zone matching & alias mapping
  let normalizedZone: Zona | null = null;
  const zLower = zClean.toLowerCase();

  if (
    zLower.includes('personal') ||
    zLower === 'pers' ||
    vLower.includes('personal') ||
    vLower === 'pers'
  ) {
    normalizedZone = 'Kevin Personal';
    if (!matchedVendor) matchedVendor = 'Kevin';
  } else if (zLower.includes('bocono') || zLower.includes('boconó')) {
    normalizedZone = 'Boconó';
  } else if (zLower.includes('turen') || zLower.includes('turén')) {
    normalizedZone = 'Turén';
  } else if (zLower.includes('rio acarigua') || zLower.includes('río acarigua')) {
    normalizedZone = 'Río Acarigua';
  } else if (zLower.includes('acarigua')) {
    normalizedZone = 'Acarigua';
  } else if (zLower.includes('san rafael') || zLower.includes('canagua')) {
    normalizedZone = 'San Rafael';
  } else if (zLower.includes('guanare')) {
    normalizedZone = 'Guanare';
  } else if (zLower.includes('barinas')) {
    normalizedZone = 'Barinas';
  } else if (zLower.includes('sabaneta')) {
    normalizedZone = 'Sabaneta';
  } else if (zLower.includes('yaracuy')) {
    normalizedZone = 'Yaracuy';
  } else if (zLower.includes('san carlos')) {
    normalizedZone = 'San Carlos';
  } else if (zLower.includes('la puerta') || zLower.includes('puerta')) {
    normalizedZone = 'La Puerta';
  } else if (zLower.includes('valera')) {
    normalizedZone = 'Valera';
  } else if (zLower.includes('cuentas clave') || zLower.includes('cc')) {
    normalizedZone = 'Cuentas Claves';
  } else if (
    zLower === 'fv' ||
    zLower.includes('bodegon') ||
    zLower.includes('farmacia') ||
    zLower.includes('espiga')
  ) {
    normalizedZone = 'FV';
    if (!matchedVendor) matchedVendor = 'FV';
  }

  if (!normalizedZone && zClean) {
    for (const z of ZONAS) {
      if (z.toLowerCase() === zLower) {
        normalizedZone = z;
        break;
      }
    }
  }

  // 3. Check Zone Ownership in mapToUse (User Management assignments)
  if (normalizedZone) {
    let zoneOwner: Vendedor | null = null;
    for (const [vKey, zList] of Object.entries(mapToUse)) {
      if (Array.isArray(zList) && zList.some((z) => z.toLowerCase().trim() === (normalizedZone as string).toLowerCase().trim())) {
        zoneOwner = vKey as Vendedor;
        break;
      }
    }

    if (zoneOwner) {
      if (!matchedVendor) {
        matchedVendor = zoneOwner;
      } else if (matchedVendor !== 'FV' && zoneOwner !== 'FV') {
        const vendorZones = mapToUse[matchedVendor] || [];
        const vendorOwnsZone = vendorZones.some((z) => z.toLowerCase().trim() === (normalizedZone as string).toLowerCase().trim());
        if (!vendorOwnsZone) {
          matchedVendor = zoneOwner;
        }
      }
    }
  }

  const finalVendor = matchedVendor || (vClean as Vendedor) || 'Kevin';

  let finalZone = normalizedZone;
  if (!finalZone) {
    const vZones = mapToUse[finalVendor];
    finalZone = (vZones && vZones.length > 0 ? (vZones[0] as Zona) : (zClean as Zona)) || 'Boconó';
  }

  return { vendedor: finalVendor as Vendedor, zona: finalZone as Zona };
}

// Default initial users
export const INITIAL_USERS: User[] = [
  {
    id: 'usr-1',
    username: 'master',
    name: 'Administrador Master',
    role: 'Master',
    active: true,
    email: 'master@fvgrupoempresarial.com',
  },
  {
    id: 'usr-2',
    username: 'carlos',
    name: 'Carlos Rivas',
    role: 'Administrador',
    active: true,
    email: 'carlos.analista@fvgrupoempresarial.com',
  },
  {
    id: 'usr-3',
    username: 'eliana',
    name: 'Eliana Mendoza',
    role: 'Administrador',
    active: true,
    email: 'eliana.analista@fvgrupoempresarial.com',
  },
  {
    id: 'usr-4',
    username: 'ana',
    name: 'Ana Gutierrez',
    role: 'Administrador',
    active: true,
    email: 'ana.analista@fvgrupoempresarial.com',
  },
  {
    id: 'usr-5',
    username: 'gerencia',
    name: 'Dirección Gerencial',
    role: 'Proyección',
    active: true,
    email: 'gerencia@fvgrupoempresarial.com',
  },
];

// Initial Exchange Rates per Date (Bs / USD)
export const INITIAL_RATES: DailyExchangeRate[] = [
  { date: '2026-08-01', rate: 68.20 },
  { date: '2026-08-02', rate: 68.20 },
  { date: '2026-08-03', rate: 68.45 },
  { date: '2026-08-04', rate: 68.50 },
  { date: '2026-08-05', rate: 68.60 },
  { date: '2026-08-06', rate: 68.75 },
];

// Initial realistic dataset
export const INITIAL_DAILY_RECORDS: DailyRecord[] = [
  {
    id: 'rec-001',
    analista: 'Carlos Rivas',
    fecha: '2026-08-01',
    tasa: 68.20,
    vendedor: 'Kevin',
    zona: 'Boconó',
    tienda: 'NINGUNA',
    banco: 'Venezuela 0098',
    ref: '849201',
    cliente: 'Comercial La Andina C.A.',
    montoBs: 102300,
    montoUSD: 1500,
    impacto: 'Ingreso Banco Hoy',
    createdAt: '2026-08-01T09:15:00Z',
  },
  {
    id: 'rec-002',
    analista: 'Eliana Mendoza',
    fecha: '2026-08-01',
    tasa: 68.20,
    vendedor: 'Gregory',
    zona: 'Acarigua',
    tienda: 'NINGUNA',
    banco: 'Banesco 4371',
    ref: '720194',
    cliente: 'Inversiones El Gran Sol',
    montoBs: 170500,
    montoUSD: 2500,
    impacto: 'Ingreso Banco Hoy',
    createdAt: '2026-08-01T10:30:00Z',
  },
  {
    id: 'rec-003',
    analista: 'Ana Gutierrez',
    fecha: '2026-08-01',
    tasa: 68.20,
    vendedor: 'FV',
    zona: 'FV',
    tienda: 'BODEGON',
    banco: 'Banesco 2181',
    ref: '930182',
    cliente: 'Bodegón Express Central',
    montoBs: 81840,
    montoUSD: 1200,
    impacto: 'Ingreso Banco Hoy',
    createdAt: '2026-08-01T11:00:00Z',
  },
  {
    id: 'rec-004',
    analista: 'Carlos Rivas',
    fecha: '2026-08-02',
    tasa: 68.20,
    vendedor: 'Luis Vallez',
    zona: 'Guanare',
    tienda: 'NINGUNA',
    banco: 'Prov 1049',
    ref: '551029',
    cliente: 'Distribuidora Llanos',
    montoBs: 136400,
    montoUSD: 2000,
    impacto: 'Ingreso Banco Hoy',
    createdAt: '2026-08-02T14:20:00Z',
  },
  {
    id: 'rec-005',
    analista: 'Carlos Rivas',
    fecha: '2026-08-03',
    tasa: 68.45,
    vendedor: 'Yoel',
    zona: 'Barinas',
    tienda: 'NINGUNA',
    banco: 'Bnc 3735',
    ref: '109283',
    cliente: 'Agroganadera Barinas',
    montoBs: 123210,
    montoUSD: 1800,
    impacto: 'Ingreso Banco Hoy',
    createdAt: '2026-08-03T08:45:00Z',
  },
  {
    id: 'rec-006',
    analista: 'Eliana Mendoza',
    fecha: '2026-08-03',
    tasa: 68.45,
    vendedor: 'Gregory',
    zona: 'Turén',
    tienda: 'NINGUNA',
    banco: 'Banplus 4752',
    ref: '883920',
    cliente: 'Silos y Granos Turén',
    montoBs: 205350,
    montoUSD: 3000,
    impacto: 'Ingreso Fecha Anterior / Extemporáneo',
    notas: 'Depósito en efectivo realizado el 28 de Julio',
    createdAt: '2026-08-03T09:30:00Z',
  },
  {
    id: 'rec-007',
    analista: 'Carlos Rivas',
    fecha: '2026-08-04',
    tasa: 68.50,
    vendedor: 'FV',
    zona: 'FV',
    tienda: 'FARMACIA',
    banco: 'Bancamiga',
    ref: '449102',
    cliente: 'Farmacia La Salud 24H',
    montoBs: 154125,
    montoUSD: 2250,
    impacto: 'Ingreso Banco Hoy',
    createdAt: '2026-08-04T10:10:00Z',
  },
  {
    id: 'rec-008',
    analista: 'Ana Gutierrez',
    fecha: '2026-08-04',
    tasa: 68.50,
    vendedor: 'Luis Ramirez',
    zona: 'Yaracuy',
    tienda: 'NINGUNA',
    banco: 'Venezuela 7538',
    ref: 'CRU-8821',
    cliente: 'Supermercado Yaracuy',
    montoBs: 68500,
    montoUSD: 1000,
    impacto: 'Cruce de Cuentas',
    notas: 'Ajuste de inventario devoluciones',
    createdAt: '2026-08-04T11:40:00Z',
  },
  {
    id: 'rec-009',
    analista: 'Carlos Rivas',
    fecha: '2026-08-05',
    tasa: 68.60,
    vendedor: 'Alejandro',
    zona: 'Cuentas Claves',
    tienda: 'NINGUNA',
    banco: 'Banesco 9282',
    ref: 'RET-0918',
    cliente: 'Supermercados Unicasa',
    montoBs: 34300,
    montoUSD: 500,
    impacto: 'Retención (IVA / ISLR)',
    notas: 'Comprobante de retención IVA 75%',
    createdAt: '2026-08-05T09:00:00Z',
  },
  {
    id: 'rec-010',
    analista: 'Eliana Mendoza',
    fecha: '2026-08-05',
    tasa: 68.60,
    vendedor: 'FV',
    zona: 'FV',
    tienda: 'ESPIGA',
    banco: 'Plaza',
    ref: '302910',
    cliente: 'Inversiones Espiga de Oro',
    montoBs: 212660,
    montoUSD: 3100,
    impacto: 'Ingreso Banco Hoy',
    createdAt: '2026-08-05T13:15:00Z',
  },
  {
    id: 'rec-011',
    analista: 'Carlos Rivas',
    fecha: '2026-08-06',
    tasa: 68.75,
    vendedor: 'Kevin',
    zona: 'La Puerta',
    tienda: 'NINGUNA',
    banco: 'Venezuela 7525',
    ref: '662019',
    cliente: 'Hotel y Posada Los Andes',
    montoBs: 110000,
    montoUSD: 1600,
    impacto: 'Ingreso Banco Hoy',
    createdAt: '2026-08-06T08:30:00Z',
  },
  {
    id: 'rec-012',
    analista: 'Carlos Rivas',
    fecha: '2026-08-06',
    tasa: 68.75,
    vendedor: 'Gustavo',
    zona: 'Valera',
    tienda: 'NINGUNA',
    banco: 'Banesco 2713',
    ref: '990182',
    cliente: 'Valera Muestra C.A.',
    montoBs: 96250,
    montoUSD: 1400,
    impacto: 'Ingreso Banco Hoy',
    createdAt: '2026-08-06T09:45:00Z',
  },
];
