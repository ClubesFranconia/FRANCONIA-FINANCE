import type {
  Club,
  Organization,
  TransactionCategory,
} from '../types/finance.ts';

export const DEFAULT_ORGANIZATION: Organization = {
  id: 'franconia',
  name: 'Ministerio de Clubes Franconia',
  churchName: 'Iglesia Adventista del Séptimo Día Franconia',
  association: 'Asociación Dominicana del Sureste',
  currency: 'DOP',
  timezone: 'America/Santo_Domingo',
  fiscalYear: 2026,
};

export const DEFAULT_CLUBS: Club[] = [
  {
    id: 'ministerio-franconia',
    name: 'Ministerio de Clubes Franconia',
    shortName: 'Ministerio',
    type: 'ministerio',
    isParentEntity: true,
    directorName: 'Coordinación General Franconia',
    treasurerName: 'Tesorería General Franconia',
    active: true,
  },
  {
    id: 'aventureros-delfines',
    name: 'Aventureros – Delfines de Cristo',
    shortName: 'Aventureros',
    type: 'aventureros',
    isParentEntity: false,
    directorName: 'Dirección Aventureros',
    treasurerName: 'Tesorería Aventureros',
    active: true,
  },
  {
    id: 'conquistadores-javerim',
    name: 'Conquistadores – Javerim',
    shortName: 'Conquistadores',
    type: 'conquistadores',
    isParentEntity: false,
    directorName: 'Dirección Conquistadores',
    treasurerName: 'Tesorería Conquistadores',
    active: true,
  },
  {
    id: 'guias-hawks',
    name: "Guías Mayores – Hawk's Holiness",
    shortName: 'Guías Mayores',
    type: 'guias_mayores',
    isParentEntity: false,
    directorName: 'Dirección Guías Mayores',
    treasurerName: 'Tesorería Guías Mayores',
    active: true,
  },
];

export const DEFAULT_CATEGORIES: TransactionCategory[] = [
  // Ingresos
  { id: 'ing-cuotas', name: 'Cuotas de miembros', type: 'ingreso', description: 'Cuotas mensuales o semanales de los miembros del club', active: true },
  { id: 'ing-inscripciones', name: 'Inscripciones', type: 'ingreso', description: 'Matrícula anual e inscripciones de nuevos miembros', active: true },
  { id: 'ing-campamentos', name: 'Campamentos', type: 'ingreso', description: 'Aportes para campamentos locales y distritales', active: true },
  { id: 'ing-camporees', name: 'Camporees', type: 'ingreso', description: 'Cuotas y fondos recaudados para camporees', active: true },
  { id: 'ing-donaciones', name: 'Donaciones', type: 'ingreso', description: 'Donaciones voluntarias de hermanos y colaboradores', active: true },
  { id: 'ing-ofrendas', name: 'Ofrendas', type: 'ingreso', description: 'Ofrendas especiales recogidas en cultos de club', active: true },
  { id: 'ing-actividades', name: 'Actividades especiales', type: 'ingreso', description: 'Recaudación de ferias, ventas pro-fondos y eventos', active: true },
  { id: 'ing-patrocinios', name: 'Patrocinios', type: 'ingreso', description: 'Apoyo financiero de patrocinadores e instituciones', active: true },
  { id: 'ing-otros', name: 'Otros ingresos', type: 'ingreso', description: 'Ingresos extraordinarios no clasificados', active: true },

  // Egresos
  { id: 'egr-alimentacion', name: 'Alimentación', type: 'egreso', description: 'Compra de alimentos, agua y refrigerios', active: true },
  { id: 'egr-transporte', name: 'Transporte', type: 'egreso', description: 'Alquiler de autobuses, combustible y peajes', active: true },
  { id: 'egr-uniformes', name: 'Uniformes', type: 'egreso', description: 'Pañoletas, insignias, galones y uniformes de gala/campo', active: true },
  { id: 'egr-materiales', name: 'Materiales', type: 'egreso', description: 'Manuales, cuadernillos de especialidades y papelería', active: true },
  { id: 'egr-campamentos', name: 'Campamentos', type: 'egreso', description: 'Alquiler de terreno, logística y permisos de campamento', active: true },
  { id: 'egr-camporees', name: 'Camporees', type: 'egreso', description: 'Inscripción oficial y montaje para camporee', active: true },
  { id: 'egr-insumos', name: 'Insumos', type: 'egreso', description: 'Botiquín, sogas, útiles de limpieza y cocina', active: true },
  { id: 'egr-actividades', name: 'Actividades', type: 'egreso', description: 'Eventos recreativos, investiduras y caminatas', active: true },
  { id: 'egr-equipamiento', name: 'Equipamiento', type: 'egreso', description: 'Carpas, estufas, banderines y tambores', active: true },
  { id: 'egr-administracion', name: 'Administración', type: 'egreso', description: 'Gastos operativos, impresiones y comisiones bancarias', active: true },
  { id: 'egr-otros', name: 'Otros gastos', type: 'egreso', description: 'Egresos diversos debidamente justificados', active: true },
];
