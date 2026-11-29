import React from 'react';
import { Eye, Lock, ShieldCheck } from 'lucide-react';

interface LoginViewProps {
  onGoogleLogin: () => void;
  onEnterDemo: () => void;
  loading: boolean;
  authError: string | null;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onGoogleLogin,
  onEnterDemo,
  loading,
  authError,
}) => {
  return (
    <div className="min-h-screen bg-slate-50 grid grid-cols-1 lg:grid-cols-12 items-stretch">
      {/* Columna Izquierda: Acceso Institucional */}
      <div className="lg:col-span-6 flex flex-col justify-between p-8 sm:p-12 lg:p-16 bg-white border-r border-slate-200">
        <div className="flex items-center gap-3.5">
          <img
            src="/assets/aistudio/image_f66ba046.png"
            alt="Logo oficial del Ministerio de Clubes Franconia"
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-full object-cover border border-[#E59F25]/60 shrink-0"
          />
          <div>
            <p className="text-base font-bold tracking-tight text-[#431019]">
              FRANCONIA FINANCE
            </p>
            <p className="text-xs text-slate-500">
              Ministerio de Clubes Franconia · IASD Sureste
            </p>
          </div>
        </div>

        <div className="my-10 max-w-md">
          <p className="text-xs font-semibold text-[#B91C1C] mb-2">
            Plataforma Contable Institucional · Peso Dominicano (DOP)
          </p>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance] mb-4">
            Gestión financiera transparente para cada club del ministerio.
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed mb-8">
            Control centralizado de ingresos, egresos, transferencias internas, presupuestos y auditoría contable para Aventureros, Conquistadores y Guías Mayores.
          </p>

          {authError && (
            <div
              role="alert"
              className="mb-6 p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-800"
            >
              {authError}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={onGoogleLogin}
              disabled={loading}
              className="w-full flex items-center justify-center gap-3 px-5 py-3 bg-[#5B1823] text-white text-sm font-semibold rounded-lg hover:bg-[#431019] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4 text-[#F5B841]" />
              {loading ? 'Conectando con cuenta institucional...' : 'Iniciar sesión con Google'}
            </button>

            <button
              type="button"
              onClick={onEnterDemo}
              disabled={loading}
              className="w-full flex items-center justify-center gap-2.5 px-5 py-3 bg-white text-[#431019] border border-slate-300 text-sm font-medium rounded-lg hover:bg-amber-50/40 transition-colors cursor-pointer"
            >
              <Eye className="w-4 h-4 text-[#5B1823]" />
              Explorar Modo Demostración (Datos Ficticios)
            </button>
          </div>

          <div className="mt-8 pt-6 border-t border-slate-200 space-y-2 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#5B1823] shrink-0" />
              <span>Control de acceso por roles (RBAC) y trazabilidad inmutable de movimientos.</span>
            </div>
            <p className="text-slate-500">
              Nota: El modo demostración utiliza datos ficticios en memoria sin afectar la base de datos institucional real.
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          Iglesia Adventista del Séptimo Día · Asociación Dominicana del Sureste · Zona horaria America/Santo_Domingo
        </p>
      </div>

      {/* Columna Derecha: Visual Arquitectónico Institucional */}
      <div className="hidden lg:block lg:col-span-6 relative bg-[#431019] overflow-hidden">
        <img
          src="/src/assets/images/franconia_atrium_1795923710516.jpg"
          alt="Atrio institucional luminoso con arquitectura en piedra travertino"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover opacity-80"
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
