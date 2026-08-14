export type UserRole = 'Master' | 'Administrador' | 'Proyección';

export interface User {
  id: string;
  username: string;
  name: string;
  role: UserRole;
  active: boolean;
  email: string;
}

export type Vendedor = 
  | 'Kevin' 
  | 'Gregory' 
  | 'Luis Vallez' 
  | 'Yoel' 
  | 'Luis Ramirez' 
  | 'Alejandro' 
  | 'FV' 
  | 'Gustavo';

export type Zona = 
  | 'Boconó' 
  | 'Yaracuy' 
  | 'Sabaneta' 
  | 'La Puerta' 
  | 'Acarigua' 
  | 'Turén' 
  | 'San Carlos' 
  | 'Río Acarigua' 
  | 'Guanare' 
  | 'Barinas' 
  | 'San Rafael' 
  | 'Valera' 
  | 'Kevin Personal' 
  | 'Cuentas Claves' 
  | 'FV';

export type Tienda = 'BODEGON' | 'FARMACIA' | 'ESPIGA' | 'NINGUNA';

export type Banco = 
  | 'Venezuela 0098' 
  | 'Venezuela 7538' 
  | 'Venezuela 7525' 
  | 'Vzla 4863' 
  | 'Banesco 4371' 
  | 'Banesco 2181' 
  | 'Banesco 2713' 
  | 'Banesco 2761' 
  | 'Banesco 9282' 
  | 'Banesco 2155' 
  | 'Banesco 0166' 
  | 'Banesco 9107' 
  | 'Prov 1049' 
  | 'Prov 3902' 
  | 'Prov 0163' 
  | 'Bnc 3735' 
  | 'Banplus 4752' 
  | 'Banplus 6005' 
  | 'Bancamiga' 
  | 'Plaza';

export type TipoImpacto = 
  | 'Ingreso Banco Hoy' 
  | 'Ingreso Fecha Anterior / Extemporáneo' 
  | 'Cruce de Cuentas' 
  | 'Retención (IVA / ISLR)';

export interface DailyRecord {
  id: string;
  analista: string;
  fecha: string; // YYYY-MM-DD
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
  notas?: string;
  createdAt: string;
}

export interface DailyExchangeRate {
  date: string; // YYYY-MM-DD
  rate: number;
}

export interface RouteStatus {
  weekId: string; // e.g. "2026-W31"
  vendedor: Vendedor;
  zona: Zona;
  visited: boolean;
}

export interface WeeklyProjection {
  weekId: string; // e.g. "2026-W31"
  sellerOrZoneKey: string; // e.g. "Kevin_Boconó"
  projectionUSD: number;
}

export type ModuleTab = 
  | 'dashboard' 
  | 'daily_registration' 
  | 'finance_daily' 
  | 'weekly_matrix' 
  | 'monthly_report' 
  | 'smart_import' 
  | 'weekly_projection'
  | 'users';
