import React, { useState } from 'react';
import { KeyRound, Lock, Moon, ShieldCheck, Sun, User } from 'lucide-react';
import type { ThemeMode } from '../lib/theme';

interface LoginViewProps {
  needsAdminSetup: boolean;
  defaultAdminUsername: string;
  isEphemeralVercel: boolean;
  onUsernameLogin: (username: string, password: string) => Promise<void>;
  onSetupAdmin: (username: string, displayName: string, password: string) => Promise<void>;
  loading: boolean;
  authError: string | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  needsAdminSetup,
  defaultAdminUsername,
  isEphemeralVercel,
  onUsernameLogin,
  onSetupAdmin,
  loading,
  authError,
  theme,
  onToggleTheme,
}) => {
  const [username, setUsername] = useState(needsAdminSetup ? defaultAdminUsername : '');
  const [displayName, setDisplayName] = useState('Administrador General Franconia');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (needsAdminSetup) {
      if (password !== confirmPassword) {
        setLocalError('Las contraseñas no coinciden.');
        return;
      }
      await onSetupAdmin(username.trim(), displayName.trim(), password);
      return;
    }

    await onUsernameLogin(username.trim(), password);
  };

  const shownError = localError || authError;

  return (
    <div className="min-h-screen bg-[#FAF8F8] dark:bg-slate-950 grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Columna Izquierda: Acceso Institucional */}
      <div className="lg:col-span-6 flex flex-col justify-between p-6 sm:p-8 lg:px-12 lg:py-8 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src="/assets/aistudio/image_f66ba046.png"
              alt="Logo oficial del Ministerio de Clubes Franconia"
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-[#E59F25]/60 shrink-0"
            />
            <div className="min-w-0">
              <p className="text-base font-bold tracking-tight text-[#431019] dark:text-[#F5B841] truncate">
                FRANCONIA FINANCE
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Ministerio de Clubes Franconia · IASD Sureste
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-[#F5B841]" />
                <span>Modo claro</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-[#5B1823]" />
                <span>Modo oscuro</span>
              </>
            )}
          </button>
        </div>

        <div className="my-5 max-w-md w-full">
          <p className="text-xs font-semibold text-[#B91C1C] dark:text-[#F5B841] mb-1.5">
            Plataforma Contable Institucional · Peso Dominicano (DOP)
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance] mb-2.5">
            {needsAdminSetup
              ? 'Configura el usuario administrador inicial.'
              : 'Gestión financiera transparente para cada club.'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
            {needsAdminSetup
              ? 'Define el nombre de usuario y contraseña del Administrador General para activar la base de datos y crear luego las cuentas de Javerim, Delfines de Cristo y Hawk’s Holiness.'
              : 'Ingresa con tu nombre de usuario y contraseña asignados para administrar ingresos, egresos, transferencias y presupuestos.'}
          </p>

          {isEphemeralVercel && (
            <div className="mb-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              Aviso de despliegue: Agrega la variable <strong>DATABASE_URL</strong> (PostgreSQL de Neon o Supabase) en Vercel para que los usuarios y movimientos persistan de forma permanente.
            </div>
          )}

          {shownError && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 leading-relaxed"
            >
              {shownError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5 mb-5">
            {needsAdminSetup && (
              <div>
                <label htmlFor="auth-fullname" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nombre completo del Administrador *
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#5B1823] dark:focus:border-[#E59F25]"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-username" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Nombre de usuario *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ej. franconia, javerim, delfines o hawks"
                  className="w-full pl-9 pr-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#5B1823] dark:focus:border-[#E59F25]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Contraseña *
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete={needsAdminSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full pl-9 pr-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#5B1823] dark:focus:border-[#E59F25]"
                />
              </div>
            </div>

            {needsAdminSetup && (
              <div>
                <label htmlFor="auth-password-confirm" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Confirmar contraseña *
                </label>
                <input
                  id="auth-password-confirm"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repite tu contraseña"
                  className="w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#5B1823] dark:focus:border-[#E59F25]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2.5 px-5 py-2.5 bg-[#5B1823] text-white text-sm font-semibold rounded-lg hover:bg-[#431019] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4 text-[#F5B841]" />
              {loading
                ? 'Verificando acceso...'
                : needsAdminSetup
                ? 'Crear Administrador y Entrar'
                : 'Iniciar sesión'}
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#5B1823] dark:text-[#F5B841] shrink-0" />
              <span>Control de acceso por usuario, contraseña cifrada y permisos RBAC por club.</span>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400 dark:text-slate-500">
          Iglesia Adventista del Séptimo Día · Asociación Dominicana del Sureste · Zona horaria America/Santo_Domingo
        </p>
      </div>

      {/* Columna Derecha: Visual Arquitectónico Institucional */}
      <div className="hidden lg:block lg:col-span-6 lg:sticky lg:top-0 lg:h-screen relative bg-[#431019] overflow-hidden">
        <img
          src="/src/assets/images/franconia_atrium_1795923710516.jpg"
          alt="Atrio institucional luminoso con arquitectura en piedra travertino"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-80 dark:opacity-65"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#360B13]/95 via-[#431019]/45 to-transparent flex flex-col justify-end p-12">
          <div className="max-w-lg text-white">
            <p className="text-xs font-semibold text-[#F5B841] mb-2">
              Estructura Organizacional Integrada
            </p>
            <h2 className="text-2xl font-semibold leading-snug mb-3">
              Ministerio de Clubes Franconia
            </h2>
            <p className="text-sm text-slate-200 leading-relaxed">
              Aventureros – Delfines de Cristo · Conquistadores – Javerim · Guías Mayores – Hawk&apos;s Holiness
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
