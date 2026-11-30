import React, { useMemo, useState } from 'react';
import { KeyRound, Plus, Shield } from 'lucide-react';
import { ROLE_LABELS, formatDateTimeSantoDomingo } from '../lib/accounting';
import type { Club, RolePermissions, RoleType, UserRoleRecord } from '../types/finance';

interface UsersViewProps {
  users: UserRoleRecord[];
  clubs: Club[];
  currentUser: UserRoleRecord;
  permissions: RolePermissions;
  onCreateUser: (payload: {
    username: string;
    displayName: string;
    role: RoleType;
    clubId: string;
    password: string;
    active: boolean;
  }) => Promise<void>;
  onUpdateUserRole: (
    target: UserRoleRecord,
    role: RoleType,
    clubId: string,
    active: boolean,
    newPassword?: string
  ) => Promise<void>;
}

const ROLE_DESCRIPTIONS: { role: RoleType; summary: string }[] = [
  {
    role: 'admin_general',
    summary: 'Acceso completo a todos los clubes, usuarios, categorías, auditoría y configuración.',
  },
  {
    role: 'tesorero_general',
    summary: 'Acceso global a finanzas de todos los clubes, registro, validación, cierres e informes.',
  },
  {
    role: 'director_club',
    summary: 'Acceso únicamente a su club para consulta de balance, movimientos y presupuestos.',
  },
  {
    role: 'tesorero_club',
    summary: 'Registro de ingresos, egresos, comprobantes e informes exclusivamente de su club.',
  },
];

const CLUB_TEMPLATES = [
  { label: 'Delfines', username: 'delfines', displayName: 'Tesorería Aventureros – Delfines de Cristo', clubId: 'aventureros-delfines', role: 'tesorero_club' as RoleType },
  { label: 'Javerim', username: 'javerim', displayName: 'Tesorería Conquistadores – Javerim', clubId: 'conquistadores-javerim', role: 'tesorero_club' as RoleType },
  { label: "Hawk's", username: 'hawks', displayName: "Tesorería Guías Mayores – Hawk's Holiness", clubId: 'guias-hawks', role: 'tesorero_club' as RoleType },
];

function generateRandomPassword(length = 12): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export const UsersView: React.FC<UsersViewProps> = ({
  users,
  clubs,
  currentUser,
  permissions,
  onCreateUser,
  onUpdateUserRole,
}) => {
  const [createOpen, setCreateOpen] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<RoleType>('tesorero_club');
  const [newClubId, setNewClubId] = useState('conquistadores-javerim');
  const [newPassword, setNewPassword] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [lastCreatedCreds, setLastCreatedCreds] = useState<{
    username: string;
    password: string;
    clubName: string;
  } | null>(null);

  const [editingUser, setEditingUser] = useState<UserRoleRecord | null>(null);
  const [editRole, setEditRole] = useState<RoleType>('tesorero_club');
  const [editClubId, setEditClubId] = useState('ministerio-franconia');
  const [editActive, setEditActive] = useState(true);
  const [editPassword, setEditPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const clubMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of clubs) m.set(c.id, c.name);
    return m;
  }, [clubs]);

  const openCreate = () => {
    setCreateError(null);
    setNewUsername('');
    setNewDisplayName('');
    setNewRole('tesorero_club');
    setNewClubId('conquistadores-javerim');
    setNewPassword(generateRandomPassword());
    setCreateOpen(true);
  };

  const applyTemplate = (tpl: (typeof CLUB_TEMPLATES)[number]) => {
    setNewUsername(tpl.username);
    setNewDisplayName(tpl.displayName);
    setNewClubId(tpl.clubId);
    setNewRole(tpl.role);
    if (!newPassword) setNewPassword(generateRandomPassword());
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setSaving(true);
    try {
      await onCreateUser({
        username: newUsername.trim().toLowerCase(),
        displayName: newDisplayName.trim(),
        role: newRole,
        clubId: newClubId,
        password: newPassword,
        active: true,
      });
      setLastCreatedCreds({
        username: newUsername.trim().toLowerCase(),
        password: newPassword,
        clubName: clubMap.get(newClubId) || newClubId,
      });
      setCreateOpen(false);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (u: UserRoleRecord) => {
    setEditingUser(u);
    setEditRole(u.role);
    setEditClubId(u.clubId);
    setEditActive(u.active);
    setEditPassword('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    try {
      await onUpdateUserRole(
        editingUser,
        editRole,
        editClubId,
        editActive,
        editPassword.trim() || undefined
      );
      setEditingUser(null);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Aviso de credencial recién creada (solo en memoria tras creación) */}
      {lastCreatedCreds && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-emerald-900 dark:text-emerald-100 space-y-1">
            <p className="font-semibold text-sm">
              Usuario creado para {lastCreatedCreds.clubName}
            </p>
            <p>
              Usuario: <strong className="font-mono">{lastCreatedCreds.username}</strong> · Contraseña:{' '}
              <strong className="font-mono">{lastCreatedCreds.password}</strong>
            </p>
            <p className="text-emerald-800 dark:text-emerald-300">
              Guarda o entrega estas credenciales ahora; por seguridad la contraseña no volverá a mostrarse en texto plano.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLastCreatedCreds(null)}
            className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 underline shrink-0 cursor-pointer"
          >
            Ocultar
          </button>
        </div>
      )}

      {/* Matriz de roles */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <Shield className="w-4 h-4 text-[#5B1823] dark:text-[#F5B841]" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Matriz de Roles y Permisos (RBAC)
          </h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {ROLE_DESCRIPTIONS.map((item) => (
            <div key={item.role} className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-1">
                {ROLE_LABELS[item.role]}
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.summary}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Tabla de usuarios */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Usuarios registrados ({users.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Cada usuario inicia sesión con su nombre de usuario y contraseña; los permisos se validan en el servidor.
            </p>
          </div>
          {permissions.canManageUsers && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#5B1823] text-white text-xs font-semibold rounded-lg hover:bg-[#431019] whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#F5B841]" />
              Crear Usuario
            </button>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">Usuario</th>
                <th className="py-3 px-4">Rol asignado</th>
                <th className="py-3 px-4">Club / Alcance</th>
                <th className="py-3 px-4">Estado</th>
                <th className="py-3 px-4">Actualización</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {users.map((u) => (
                <tr key={u.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                      {u.displayName}
                      {u.uid === currentUser.uid ? ' (Sesión actual)' : ''}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400 font-mono">
                      @{u.username || u.email.split('@')[0]}
                    </p>
                  </td>
                  <td className="py-3 px-4 font-medium text-slate-800 dark:text-slate-200">
                    {ROLE_LABELS[u.role]}
                  </td>
                  <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                    {clubMap.get(u.clubId) || u.clubId}
                  </td>
                  <td className="py-3 px-4">
                    <span className={u.active ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-red-700 dark:text-red-400 font-semibold'}>
                      {u.active ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                    {formatDateTimeSantoDomingo(u.updatedAt)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    {permissions.canManageUsers && (
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        Editar / Clave
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Crear Usuario */}
      {createOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="usr-create-title"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-xl"
          >
            <h2 id="usr-create-title" className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Crear Usuario por Club
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Asigna un nombre de usuario y contraseña para Javerim, Delfines de Cristo, Hawk&apos;s Holiness o Ministerio.
            </p>

            <div className="flex flex-wrap gap-1.5 mb-4">
              {CLUB_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.username}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="px-2.5 py-1 text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-md hover:bg-rose-50 dark:hover:bg-[#5B1823]/40 hover:text-[#5B1823] dark:hover:text-[#F5B841] cursor-pointer"
                >
                  Plantilla {tpl.label}
                </button>
              ))}
            </div>

            {createError && (
              <div role="alert" className="mb-3 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-xs text-red-800 dark:text-red-200">
                {createError}
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-3.5">
              <div>
                <label htmlFor="new-username" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nombre de usuario * (sin espacios)
                </label>
                <input
                  id="new-username"
                  type="text"
                  required
                  minLength={3}
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                  placeholder="Ej. javerim, delfines o hawks"
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                />
              </div>

              <div>
                <label htmlFor="new-displayname" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nombre completo / Cargo *
                </label>
                <input
                  id="new-displayname"
                  type="text"
                  required
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder="Ej. Tesorero Club Javerim"
                  className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="new-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Rol *
                  </label>
                  <select
                    id="new-role"
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as RoleType)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    <option value="tesorero_club">Tesorero de club</option>
                    <option value="director_club">Director de club</option>
                    <option value="tesorero_general">Tesorero general</option>
                    <option value="admin_general">Administrador general</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="new-club" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Club *
                  </label>
                  <select
                    id="new-club"
                    value={newClubId}
                    onChange={(e) => setNewClubId(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  >
                    {clubs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.shortName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="new-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Contraseña inicial *
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewPassword(generateRandomPassword())}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#5B1823] dark:text-[#F5B841] hover:underline cursor-pointer"
                  >
                    <KeyRound className="w-3 h-3" />
                    Generar otra
                  </button>
                </div>
                <input
                  id="new-password"
                  type="text"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#5B1823] rounded-lg hover:bg-[#431019] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Creando...' : 'Guardar Usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal edición de rol y contraseña */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="usr-edit-title"
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-xl"
          >
            <h2 id="usr-edit-title" className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
              Editar Permisos y Contraseña
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              {editingUser.displayName} · @{editingUser.username || editingUser.email.split('@')[0]}
            </p>
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label htmlFor="usr-role" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Rol del usuario
                </label>
                <select
                  id="usr-role"
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as RoleType)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="admin_general">Administrador general</option>
                  <option value="tesorero_general">Tesorero general</option>
                  <option value="director_club">Director de club</option>
                  <option value="tesorero_club">Tesorero de club</option>
                  <option value="pendiente">Pendiente de asignación</option>
                </select>
              </div>

              <div>
                <label htmlFor="usr-club" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Club asignado
                </label>
                <select
                  id="usr-club"
                  value={editClubId}
                  onChange={(e) => setEditClubId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {clubs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="usr-newpass" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nueva contraseña (dejar vacío para mantener la actual)
                </label>
                <input
                  id="usr-newpass"
                  type="text"
                  minLength={6}
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder="Opcional · mínimo 6 caracteres"
                  className="w-full px-3 py-2 text-sm font-mono bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:border-[#5B1823] dark:focus:border-[#F5B841]"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                />
                <span>Usuario activo con acceso habilitado</span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#5B1823] rounded-lg hover:bg-[#431019] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
