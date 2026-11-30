import React, { useState } from 'react';
import { Download, Lock, Plus, Save } from 'lucide-react';
import { ROLE_LABELS, formatDateTimeSantoDomingo } from '../lib/accounting';
import type {
  AccountingPeriod,
  Organization,
  RolePermissions,
  TransactionCategory,
  TransactionType,
  UserRoleRecord,
} from '../types/finance';

interface SettingsViewProps {
  organization: Organization;
  categories: TransactionCategory[];
  periods: AccountingPeriod[];
  userRole: UserRoleRecord;
  permissions: RolePermissions;
  onUpdateOrganization: (org: Organization) => Promise<void>;
  onSaveCategory: (cat: TransactionCategory) => Promise<void>;
  onSavePeriod: (period: AccountingPeriod) => Promise<void>;
  onUpdateOwnProfile: (displayName: string, phone: string) => Promise<void>;
  onExportBackupJson: () => void;
}

type SettingsTab = 'perfil' | 'organizacion' | 'categorias' | 'cierres' | 'respaldo';

export const SettingsView: React.FC<SettingsViewProps> = ({
  organization,
  categories,
  periods,
  userRole,
  permissions,
  onUpdateOrganization,
  onSaveCategory,
  onSavePeriod,
  onUpdateOwnProfile,
  onExportBackupJson,
}) => {
  const [tab, setTab] = useState<SettingsTab>('perfil');

  // Perfil
  const [profileName, setProfileName] = useState(userRole.displayName);
  const [profilePhone, setProfilePhone] = useState(userRole.phone || '');
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  // Organización
  const [orgName, setOrgName] = useState(organization.name);
  const [churchName, setChurchName] = useState(organization.churchName);
  const [association, setAssociation] = useState(organization.association);
  const [fiscalYear, setFiscalYear] = useState(organization.fiscalYear);
  const [orgMsg, setOrgMsg] = useState<string | null>(null);

  // Nueva categoría
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<TransactionType>('ingreso');
  const [catDesc, setCatDesc] = useState('');

  // Nuevo cierre / período
  const [periodType, setPeriodType] = useState<'mensual' | 'anual'>('mensual');
  const [periodYear, setPeriodYear] = useState(2026);
  const [periodMonth, setPeriodMonth] = useState(11);
  const [periodNotes, setPeriodNotes] = useState('');

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateOwnProfile(profileName, profilePhone);
    setProfileMsg('Perfil actualizado correctamente.');
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateOrganization({
      ...organization,
      name: orgName,
      churchName,
      association,
      fiscalYear,
    });
    setOrgMsg('Configuración institucional guardada.');
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    const slug = `${catType === 'ingreso' ? 'ing' : 'egr'}-${catName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')}-${Date.now().toString(36).slice(-4)}`;
    await onSaveCategory({
      id: slug,
      name: catName.trim(),
      type: catType,
      description: catDesc.trim(),
      active: true,
    });
    setCatName('');
    setCatDesc('');
  };

  const handleCreateOrClosePeriod = async (status: 'abierto' | 'cerrado') => {
    const periodKey =
      periodType === 'anual'
        ? String(periodYear)
        : `${periodYear}-${String(periodMonth).padStart(2, '0')}`;
    await onSavePeriod({
      id: periodKey,
      periodKey,
      periodType,
      year: periodYear,
      ...(periodType === 'mensual' ? { month: periodMonth } : {}),
      status,
      notes: periodNotes.trim() || `Cierre ${periodType} ${periodKey}`,
    });
    setPeriodNotes('');
  };

  return (
    <div className="space-y-5">
      {/* Sub-navegación de pestañas */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-2 flex flex-wrap gap-1">
        {(
          [
            { id: 'perfil', label: 'Perfil de Usuario' },
            { id: 'organizacion', label: 'Organización' },
            { id: 'categorias', label: 'Categorías Contables' },
            { id: 'cierres', label: 'Cierres Financieros' },
            { id: 'respaldo', label: 'Respaldo de Datos' },
          ] as { id: SettingsTab; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-[#5B1823] text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Perfil */}
      {tab === 'perfil' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-xl">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">Perfil de Usuario</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
            Usuario: @{userRole.username || userRole.email.split('@')[0]} · Rol: {ROLE_LABELS[userRole.role]}
          </p>
          {profileMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-800 dark:text-emerald-200">
              {profileMsg}
            </div>
          )}
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nombre completo
              </label>
              <input
                id="prof-name"
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Teléfono de contacto
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                placeholder="Ej. 809-555-0140"
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#5B1823] text-white text-xs font-semibold rounded-lg hover:bg-[#431019] cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Guardar perfil
            </button>
          </form>
        </section>
      )}

      {/* Organización */}
      {tab === 'organizacion' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-2xl">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Configuración de la Organización
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-5">
            Estos datos aparecen en el encabezado oficial de todos los reportes PDF y Excel.
          </p>
          {orgMsg && (
            <div className="mb-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 text-xs text-emerald-800 dark:text-emerald-200">
              {orgMsg}
            </div>
          )}
          <form onSubmit={handleSaveOrg} className="space-y-4">
            <div>
              <label htmlFor="org-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nombre del Ministerio
              </label>
              <input
                id="org-name"
                type="text"
                disabled={!permissions.canConfigureOrg}
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg disabled:bg-slate-100 dark:disabled:bg-slate-800/60"
              />
            </div>
            <div>
              <label htmlFor="org-church" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Iglesia
              </label>
              <input
                id="org-church"
                type="text"
                disabled={!permissions.canConfigureOrg}
                value={churchName}
                onChange={(e) => setChurchName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg disabled:bg-slate-100 dark:disabled:bg-slate-800/60"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="org-assoc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Asociación / Campo
                </label>
                <input
                  id="org-assoc"
                  type="text"
                  disabled={!permissions.canConfigureOrg}
                  value={association}
                  onChange={(e) => setAssociation(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg disabled:bg-slate-100 dark:disabled:bg-slate-800/60"
                />
              </div>
              <div>
                <label htmlFor="org-fy" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Año fiscal activo
                </label>
                <input
                  id="org-fy"
                  type="number"
                  disabled={!permissions.canConfigureOrg}
                  value={fiscalYear}
                  onChange={(e) => setFiscalYear(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg disabled:bg-slate-100 dark:disabled:bg-slate-800/60"
                />
              </div>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Moneda principal: <strong className="text-slate-700 dark:text-slate-200">Peso Dominicano (DOP / RD$)</strong> · Zona horaria: <strong className="text-slate-700 dark:text-slate-200">America/Santo_Domingo</strong>
            </p>
            {permissions.canConfigureOrg && (
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#5B1823] text-white text-xs font-semibold rounded-lg hover:bg-[#431019] cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Guardar configuración
              </button>
            )}
          </form>
        </section>
      )}

      {/* Categorías */}
      {tab === 'categorias' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {permissions.canManageCategories && (
            <section className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 h-fit">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
                Nueva Categoría Contable
              </h2>
              <form onSubmit={handleAddCategory} className="space-y-3">
                <div>
                  <label htmlFor="cat-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nombre *
                  </label>
                  <input
                    id="cat-name"
                    type="text"
                    required
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="Ej. Mantenimiento de carpas"
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="cat-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tipo *
                  </label>
                  <select
                    id="cat-type"
                    value={catType}
                    onChange={(e) => setCatType(e.target.value as TransactionType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="ingreso">Ingreso</option>
                    <option value="egreso">Egreso</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cat-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Descripción
                  </label>
                  <input
                    id="cat-desc"
                    type="text"
                    value={catDesc}
                    onChange={(e) => setCatDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#5B1823] text-white text-xs font-semibold rounded-lg hover:bg-[#431019] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar categoría
                </button>
              </form>
            </section>
          )}

          <section
            className={`${
              permissions.canManageCategories ? 'lg:col-span-8' : 'lg:col-span-12'
            } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden`}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Catálogo de Categorías ({categories.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4">Categoría</th>
                    <th className="py-2.5 px-4">Tipo</th>
                    <th className="py-2.5 px-4">Estado</th>
                    {permissions.canManageCategories && <th className="py-2.5 px-4 text-right">Acción</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {categories.map((cat) => (
                    <tr key={cat.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">{cat.name}</p>
                        {cat.description && <p className="text-slate-500 dark:text-slate-400">{cat.description}</p>}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className={cat.type === 'ingreso' ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-red-700 dark:text-red-400 font-medium'}>
                          {cat.type === 'ingreso' ? 'Ingreso' : 'Egreso'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">
                        {cat.active ? 'Activa' : 'Inactiva'}
                      </td>
                      {permissions.canManageCategories && (
                        <td className="py-2.5 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => onSaveCategory({ ...cat, active: !cat.active })}
                            className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
                          >
                            {cat.active ? 'Desactivar' : 'Activar'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Cierres Contables */}
      {tab === 'cierres' && (
        <div className="space-y-5">
          {permissions.canClosePeriods && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
                Ejecutar Cierre Financiero Mensual o Anual
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Los períodos cerrados impiden registrar o modificar movimientos sin autorización especial de Administrador general.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div>
                  <label htmlFor="per-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tipo de cierre
                  </label>
                  <select
                    id="per-type"
                    value={periodType}
                    onChange={(e) => setPeriodType(e.target.value as 'mensual' | 'anual')}
                    className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="mensual">Mensual</option>
                    <option value="anual">Anual</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="per-year" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Año
                  </label>
                  <input
                    id="per-year"
                    type="number"
                    value={periodYear}
                    onChange={(e) => setPeriodYear(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                {periodType === 'mensual' && (
                  <div>
                    <label htmlFor="per-month" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Mes
                    </label>
                    <select
                      id="per-month"
                      value={periodMonth}
                      onChange={(e) => setPeriodMonth(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                        <option key={m} value={m}>
                          Mes {String(m).padStart(2, '0')}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label htmlFor="per-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Observaciones
                  </label>
                  <input
                    id="per-notes"
                    type="text"
                    value={periodNotes}
                    onChange={(e) => setPeriodNotes(e.target.value)}
                    placeholder="Conciliación bancaria..."
                    className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleCreateOrClosePeriod('cerrado')}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#5B1823] text-white text-xs font-semibold rounded-lg hover:bg-[#431019] cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 text-[#F5B841]" />
                    Cerrar Período
                  </button>
                </div>
              </div>
            </section>
          )}

          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Historial de Períodos Contables
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Período</th>
                    <th className="py-3 px-4">Tipo</th>
                    <th className="py-3 px-4">Estado</th>
                    <th className="py-3 px-4">Cerrado por</th>
                    <th className="py-3 px-4">Notas</th>
                    {permissions.canClosePeriods && <th className="py-3 px-4 text-right">Acción</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {periods.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100">{p.periodKey}</td>
                      <td className="py-3 px-4 capitalize text-slate-700 dark:text-slate-300">{p.periodType}</td>
                      <td className="py-3 px-4">
                        <span className={p.status === 'cerrado' ? 'text-red-700 dark:text-red-400 font-semibold' : 'text-emerald-700 dark:text-emerald-400 font-semibold'}>
                          {p.status === 'cerrado' ? 'Cerrado' : 'Abierto'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400">
                        {p.closedByName ? `${p.closedByName} (${formatDateTimeSantoDomingo(p.closedAt || '')})` : '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-400">{p.notes || '—'}</td>
                      {permissions.canClosePeriods && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onSavePeriod({
                                ...p,
                                status: p.status === 'cerrado' ? 'abierto' : 'cerrado',
                              })
                            }
                            className="text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white underline cursor-pointer"
                          >
                            {p.status === 'cerrado' ? 'Reabrir' : 'Cerrar'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Respaldo */}
      {tab === 'respaldo' && (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 max-w-xl">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
            Respaldo Institucional de Información
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-5">
            Descargue una copia íntegra en formato JSON con la configuración, clubes, transacciones, transferencias, presupuestos, períodos contables y bitácora de auditoría para archivo eclesiástico.
          </p>
          <button
            type="button"
            onClick={onExportBackupJson}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#5B1823] text-white text-xs font-semibold rounded-lg hover:bg-[#431019] cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#F5B841]" />
            Descargar respaldo completo (.json)
          </button>
        </section>
      )}
    </div>
  );
};
