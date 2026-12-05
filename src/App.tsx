/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from "react";
import { useDocenteStore } from "./store/docenteStore";
import GroupCard from "./components/GroupCard";
import GroupDetails from "./components/GroupDetails";
import StudentPortal from "./components/StudentPortal";
import {
  GraduationCap,
  BookOpen,
  Plus,
  LogOut,
  User,
  Mail,
  Lock,
  ArrowRight,
  Sparkles,
  Info,
  Database,
  ArrowLeft,
  Smartphone,
  Home,
  CalendarCheck,
  FileSpreadsheet,
} from "lucide-react";
import InstallAppModal from "./components/InstallAppModal";

export default function App() {
  const currentView = useDocenteStore((state) => state.currentView);
  const setView = useDocenteStore((state) => state.setView);
  const initialize = useDocenteStore((state) => state.initialize);
  const isAuthenticated = useDocenteStore((state) => state.isAuthenticated);
  const authLoading = useDocenteStore((state) => state.authLoading);
  const authError = useDocenteStore((state) => state.authError);
  const clearAuthError = useDocenteStore((state) => state.clearAuthError);
  const currentTeacher = useDocenteStore((state) => state.currentTeacher);
  const isFirebaseMode = useDocenteStore((state) => state.isFirebaseMode);

  // Store actions
  const loginTeacher = useDocenteStore((state) => state.loginTeacher);
  const registerTeacher = useDocenteStore((state) => state.registerTeacher);
  const logoutTeacher = useDocenteStore((state) => state.logoutTeacher);
  const groups = useDocenteStore((state) => state.groups);
  const students = useDocenteStore((state) => state.students);
  const createGroup = useDocenteStore((state) => state.createGroup);
  const deleteGroup = useDocenteStore((state) => state.deleteGroup);
  const activeGroupId = useDocenteStore((state) => state.activeGroupId);
  const setActiveGroup = useDocenteStore((state) => state.setActiveGroup);

  // Local form states
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [registerName, setRegisterName] = useState("");
  const [registerEmail, setRegisterEmail] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [submitLoading, setSubmitLoading] = useState(false);

  // Group creation form states
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupYear, setGroupYear] = useState("");
  const [groupFormError, setGroupFormError] = useState<string | null>(null);
  const [showInstallModal, setShowInstallModal] = useState(false);

  // URL route handling
  useEffect(() => {
    initialize();

    // Route /portal detection
    const handleRouting = () => {
      const path = window.location.pathname;
      const hash = window.location.hash;
      if (path === "/portal" || hash === "#portal") {
        setView("student-portal");
      }
    };

    handleRouting();
    window.addEventListener("popstate", handleRouting);
    return () => window.removeEventListener("popstate", handleRouting);
  }, []);

  const handleDemoLogin = () => {
    setLoginEmail("profe@sistema.com");
    setLoginPassword("123456");
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmail.trim() || !loginPassword.trim()) return;
    setSubmitLoading(true);
    const success = await loginTeacher(loginEmail.trim(), loginPassword.trim());
    setSubmitLoading(false);
    if (success) {
      setView("teacher-dashboard");
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!registerName.trim() || !registerEmail.trim() || !registerPassword.trim()) return;
    setSubmitLoading(true);
    const success = await registerTeacher(registerName.trim(), registerEmail.trim(), registerPassword.trim());
    setSubmitLoading(false);
    if (success) {
      setView("teacher-dashboard");
    }
  };

  const handleCreateGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupFormError(null);
    const name = groupName.trim();
    const year = groupYear.trim();

    if (!name || !year) {
      setGroupFormError("Ambos campos son obligatorios.");
      return;
    }

    try {
      await createGroup(name, year);
      setGroupName("");
      setGroupYear("");
      setShowCreateGroup(false);
    } catch (err) {
      setGroupFormError("Error al crear el grupo.");
    }
  };

  if (authLoading) {
    return (
      <div id="loader-container" className="min-h-screen bg-[#FAF8F5] flex flex-col items-center justify-center">
        <div className="flex flex-col items-center">
          <img
            src="/icons/mrwhite-logo.svg"
            alt="Asistencia con MrWHITE"
            className="w-16 h-16 rounded-full shadow-md mb-4 animate-bounce"
          />
          <h2 className="text-base font-extrabold text-[#161B26]">
            Asistencia con <span className="text-[#1B3B6F]">MrWHITE</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">Cargando credenciales y base de datos...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#161B26] font-sans flex flex-col justify-between">
      {/* Top Navbar — MrWHITE Editorial Style */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-[#EAE4D9] sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-2">
          <div
            className="flex items-center gap-2.5 cursor-pointer shrink-0"
            onClick={() => {
              setActiveGroup(null);
              setView("landing");
            }}
          >
            <img
              src="/icons/mrwhite-logo.svg"
              alt="Logo MrWHITE"
              className="w-9 h-9 rounded-full shadow-xs"
            />
            <div className="flex items-center gap-2">
              <span id="app-title" className="font-extrabold text-sm sm:text-base text-[#161B26] tracking-tight">
                Asistencia con <span className="text-[#1B3B6F]">MrWHITE</span>
              </span>
              <span className="hidden md:inline-block px-2.5 py-0.5 rounded-full bg-[#F7F1E3] text-[#8A6A2C] text-[10px] font-bold uppercase tracking-wider border border-[#EADEC4]">
                Control Escolar
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-1.5 sm:gap-2">
            {/* Inicio pill */}
            <button
              id="nav-btn-inicio"
              onClick={() => {
                setActiveGroup(null);
                if (currentView === "student-dashboard") {
                  useDocenteStore.getState().logoutStudent();
                } else {
                  setView("landing");
                }
              }}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-full transition ${
                currentView === "landing"
                  ? "bg-[#1B3B6F] text-white shadow-xs"
                  : "text-slate-600 hover:text-[#1B3B6F] hover:bg-[#F5F1E8]"
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Inicio</span>
            </button>

            {/* Portal Alumnos nav item */}
            <button
              id="nav-btn-portal"
              onClick={() => setView("student-portal")}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full transition ${
                currentView === "student-portal" || currentView === "student-dashboard"
                  ? "bg-[#1B3B6F] text-white shadow-xs"
                  : "text-slate-600 hover:text-[#1B3B6F] hover:bg-[#F5F1E8]"
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">Alumnos</span>
            </button>

            {/* Profesores nav item */}
            <button
              id="nav-btn-teacher"
              onClick={() => {
                if (isAuthenticated) {
                  setView("teacher-dashboard");
                } else {
                  setView("teacher-login");
                }
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full transition ${
                currentView.startsWith("teacher")
                  ? "bg-[#1B3B6F] text-white shadow-xs"
                  : "text-slate-600 hover:text-[#1B3B6F] hover:bg-[#F5F1E8]"
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">{isAuthenticated ? "Mis Grupos" : "Profesor"}</span>
            </button>

            {/* PWA Mobile Install Button */}
            <button
              id="nav-btn-install-pwa"
              onClick={() => setShowInstallModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#F7F1E3] hover:bg-[#EFE5CE] text-[#8A6A2C] text-xs font-bold rounded-full transition border border-[#EADEC4] active:scale-95"
              title="Instalar en tu celular o pantalla de inicio"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Instalar App</span>
            </button>

            {/* Database indicator */}
            <div className="hidden lg:flex items-center gap-1.5 px-2.5 py-1 bg-[#FAF8F5] border border-[#EAE4D9] rounded-full text-[10px] font-semibold text-slate-500">
              <Database className="w-3 h-3 text-[#1B3B6F]" />
              <span>{isFirebaseMode ? "Live" : "Local"}</span>
            </div>

            {isAuthenticated && currentView.startsWith("teacher") && (
              <button
                id="nav-btn-logout-teacher"
                onClick={() => logoutTeacher()}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-[#EAE4D9] hover:bg-rose-50 hover:text-rose-600 hover:border-rose-200 rounded-full transition text-slate-500 font-semibold text-xs"
                title="Cerrar sesión Profesor"
              >
                <span className="hidden md:inline">Salir</span>
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
          </nav>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-6xl w-full mx-auto px-4 py-8 flex-grow">
        {/* VIEW 1: LANDING — MrWHITE Signature Hero */}
        {currentView === "landing" && (
          <div id="landing-view" className="py-6 md:py-12 space-y-10">
            {/* Hero Section */}
            <div className="text-center max-w-3xl mx-auto space-y-6">
              {/* Signature MrWHITE Floating Badge Card */}
              <div className="inline-flex items-center gap-3.5 px-5 py-2.5 bg-white/90 border border-[#E5DEC9] rounded-2xl shadow-xs">
                <img
                  src="/icons/mrwhite-logo.svg"
                  alt="MrWHITE"
                  className="w-11 h-11 rounded-full shrink-0"
                />
                <span className="text-xs sm:text-sm font-bold text-[#161B26] tracking-tight pr-1">
                  🔥 Say my name... <span className="text-[#1B3B6F]">¡MrWHITE!</span>
                </span>
              </div>

              <h1 className="text-3xl sm:text-5xl font-extrabold text-[#161B26] tracking-tight leading-[1.15]">
                Tu camino directo al control de
                <span className="block mt-2">
                  <span className="inline-block text-[#1B3B6F] border-b-[5px] border-[#D4A039] pb-1">
                    ASISTENCIA
                  </span>
                </span>
              </h1>

              <p className="text-sm sm:text-base text-slate-500 max-w-xl mx-auto">
                Organiza grupos, pasa lista en segundos y consulta calificaciones al instante.
              </p>

              {/* Centered Action Pills (matching MrWHITE reference) */}
              <div className="flex flex-col items-center gap-3 pt-1">
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    onClick={() => {
                      if (isAuthenticated) {
                        setView("teacher-dashboard");
                      } else {
                        setView("teacher-login");
                      }
                    }}
                    className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#1B3B6F] hover:bg-[#152F59] text-white text-xs sm:text-sm font-bold rounded-full shadow-sm transition active:scale-95"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>{isAuthenticated ? "Ir a Mis Grupos" : "Ingreso Profesor"}</span>
                  </button>

                  <button
                    onClick={() => setView("student-portal")}
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-white hover:bg-[#FBF9F5] text-[#161B26] border border-[#E5DEC9] text-xs sm:text-sm font-bold rounded-full shadow-xs transition active:scale-95"
                  >
                    <GraduationCap className="w-4 h-4 text-[#1B3B6F]" />
                    <span>Portal de Alumnos</span>
                    <span className="px-2 py-0.5 rounded-full bg-[#F7F1E3] text-[#8A6A2C] text-[10px] font-bold uppercase">
                      /portal
                    </span>
                  </button>
                </div>

                <button
                  onClick={() => setShowInstallModal(true)}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-white hover:bg-[#FBF9F5] text-[#161B26] border border-[#E5DEC9] text-xs font-bold rounded-full shadow-xs transition active:scale-95"
                >
                  <Smartphone className="w-3.5 h-3.5 text-[#0F766E]" />
                  <span>Instalar App en Celular</span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E6F7F5] text-[#0F766E] text-[10px] font-extrabold uppercase">
                    GRATIS
                  </span>
                </button>
              </div>
            </div>

            {/* 2x2 Feature / Gate Cards Grid (MrWHITE Editorial Card Style) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 max-w-4xl mx-auto pt-2">
              {/* Card 1: Profesores */}
              <div
                id="gate-teachers"
                onClick={() => {
                  if (isAuthenticated) {
                    setView("teacher-dashboard");
                  } else {
                    setView("teacher-login");
                  }
                }}
                className="group bg-white border border-[#EAE4D9] rounded-2xl p-6 hover:border-[#1B3B6F]/40 hover:shadow-md transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-[#F0F4FA] text-[#1B3B6F] rounded-xl shrink-0 group-hover:bg-[#1B3B6F] group-hover:text-white transition">
                    <BookOpen className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h3 className="text-base font-extrabold text-[#161B26] group-hover:text-[#1B3B6F] transition">
                        Acceso para Profesores
                      </h3>
                      <span className="px-2 py-0.5 rounded-full bg-[#E6F7F5] text-[#0F766E] text-[10px] font-extrabold uppercase tracking-wide">
                        DOCENTES
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Crea tus grupos, configura rúbricas de evaluación, importa alumnos desde Excel/CSV y administra calificaciones.
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1B3B6F] group-hover:translate-x-1 transition shrink-0" />
              </div>

              {/* Card 2: Portal Alumnos */}
              <div
                id="gate-students"
                onClick={() => setView("student-portal")}
                className="group bg-white border border-[#EAE4D9] rounded-2xl p-6 hover:border-[#D4A039]/60 hover:shadow-md transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-[#FBF4E4] text-[#B88628] rounded-xl shrink-0 group-hover:bg-[#D4A039] group-hover:text-white transition">
                    <GraduationCap className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h3 className="text-base font-extrabold text-[#161B26] group-hover:text-[#1B3B6F] transition">
                        Portal de Alumnos
                      </h3>
                      <span className="px-2 py-0.5 rounded-full bg-[#E6F7F5] text-[#0F766E] text-[10px] font-extrabold uppercase tracking-wide">
                        EN VIVO
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Consulta tus promedios ponderados, asistencias, faltas y estatus académico con tu matrícula y código único.
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1B3B6F] group-hover:translate-x-1 transition shrink-0" />
              </div>

              {/* Card 3: Pase de Lista */}
              <div
                onClick={() => {
                  if (isAuthenticated) {
                    setView("teacher-dashboard");
                  } else {
                    setView("teacher-login");
                  }
                }}
                className="group bg-white border border-[#EAE4D9] rounded-2xl p-6 hover:border-[#1B3B6F]/40 hover:shadow-md transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-[#FDF2EC] text-[#C26D3A] rounded-xl shrink-0 group-hover:bg-[#C26D3A] group-hover:text-white transition">
                    <CalendarCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h3 className="text-base font-extrabold text-[#161B26] group-hover:text-[#1B3B6F] transition">
                        Pase de Lista Inteligente
                      </h3>
                      <span className="px-2 py-0.5 rounded-full bg-[#E6F7F5] text-[#0F766E] text-[10px] font-extrabold uppercase tracking-wide">
                        MÓVIL Y PC
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Registra asistencias, faltas justificadas, eventos del día y alerta automática de Sin Derecho (SD).
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1B3B6F] group-hover:translate-x-1 transition shrink-0" />
              </div>

              {/* Card 4: Reportes Excel */}
              <div
                onClick={() => {
                  if (isAuthenticated) {
                    setView("teacher-dashboard");
                  } else {
                    setView("teacher-login");
                  }
                }}
                className="group bg-white border border-[#EAE4D9] rounded-2xl p-6 hover:border-[#0F766E]/40 hover:shadow-md transition cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-[#E6F7F5] text-[#0F766E] rounded-xl shrink-0 group-hover:bg-[#0F766E] group-hover:text-white transition">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-1">
                      <h3 className="text-base font-extrabold text-[#161B26] group-hover:text-[#1B3B6F] transition">
                        Calificaciones y Excel
                      </h3>
                      <span className="px-2 py-0.5 rounded-full bg-[#E6F7F5] text-[#0F766E] text-[10px] font-extrabold uppercase tracking-wide">
                        REPORTES
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Filtra aprobados, reprobados o SD, edita promedios en vivo y descarga reportes completos en Excel (.xlsx).
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#1B3B6F] group-hover:translate-x-1 transition shrink-0" />
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: TEACHER LOGIN */}
        {currentView === "teacher-login" && (
          <div id="teacher-login-view" className="min-h-[60vh] flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white border border-slate-100 rounded-2xl p-8 shadow-xl space-y-6">
              <div className="text-center">
                <h2 className="text-2xl font-black text-slate-800">Acceso Docente</h2>
                <p className="text-xs text-slate-400 mt-1">Ingresa con tu correo y contraseña institucional</p>
              </div>

              {authError && (
                <div id="teacher-login-error" className="bg-red-50 text-red-700 border border-red-100 rounded-xl p-3.5 text-xs flex items-center gap-2">
                  <XCircleIcon className="w-4 h-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Correo Electrónico
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      id="login-email"
                      type="email"
                      value={loginEmail}
                      onChange={(e) => { setLoginEmail(e.target.value); clearAuthError(); }}
                      placeholder="nombre@colegio.com"
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50/50 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:bg-white"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="login-password" className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Contraseña
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="login-password"
                      type="password"
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => { setLoginPassword(e.target.value); clearAuthError(); }}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50/50 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:bg-white"
                      required
                    />
                  </div>
                </div>

                <button
                  id="btn-login-submit"
                  type="submit"
                  disabled={submitLoading}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-bold rounded-lg shadow-md shadow-indigo-100 transition flex items-center justify-center"
                >
                  {submitLoading ? "Verificando..." : "Ingresar"}
                </button>
              </form>

              {/* Demo Account quick action (Very helpful for reviews) */}
              <div className="bg-slate-50 border border-slate-200/50 rounded-xl p-4 space-y-2">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                  <span>💡 Cuenta Demo (Prueba Rápida)</span>
                </div>
                <p className="text-[10px] text-slate-500">
                  Usa estas credenciales para iniciar sesión sin registrarte.
                </p>
                <div className="text-[11px] font-mono bg-white border border-slate-100 p-2 rounded text-slate-600 space-y-1">
                  <div>Correo: <span className="font-semibold text-indigo-600">profe@sistema.com</span></div>
                  <div>Clave: <span className="font-semibold text-indigo-600">123456</span></div>
                </div>
                <button
                  id="btn-autofill-demo"
                  onClick={handleDemoLogin}
                  className="w-full py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[10px] font-bold rounded-lg transition"
                >
                  Autocompletar Credenciales
                </button>
              </div>

              <div className="text-center pt-2">
                <p className="text-[11px] text-slate-400">
                  ¿No tienes una cuenta?{" "}
                  <button
                    id="btn-go-register"
                    onClick={() => { setView("teacher-register"); clearAuthError(); }}
                    className="text-indigo-600 font-semibold hover:underline"
                  >
                    Regístrate aquí
                  </button>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 3: TEACHER REGISTER */}
        {currentView === "teacher-register" && (
          <div id="teacher-register-view" className="min-h-[60vh] flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white border border-slate-100 rounded-2xl p-8 shadow-xl space-y-6">
              <div className="text-center">
                <h2 className="text-2xl font-black text-slate-800">Registro Docente</h2>
                <p className="text-xs text-slate-400 mt-1">Crea tu cuenta de profesor para administrar tus grupos</p>
              </div>

              {authError && (
                <div id="teacher-register-error" className="bg-red-50 text-red-700 border border-red-100 rounded-xl p-3.5 text-xs flex items-center gap-2">
                  <XCircleIcon className="w-4 h-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <form onSubmit={handleRegisterSubmit} className="space-y-4">
                <div>
                  <label htmlFor="reg-name" className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Nombre Completo
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <User className="w-4 h-4" />
                    </div>
                    <input
                      id="reg-name"
                      type="text"
                      value={registerName}
                      onChange={(e) => { setRegisterName(e.target.value); clearAuthError(); }}
                      placeholder="Ej: Prof. Carlos Pérez"
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50/50 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:bg-white"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Correo Electrónico
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Mail className="w-4 h-4" />
                    </div>
                    <input
                      id="reg-email"
                      type="email"
                      value={registerEmail}
                      onChange={(e) => { setRegisterEmail(e.target.value); clearAuthError(); }}
                      placeholder="nombre@colegio.com"
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50/50 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:bg-white"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-password" className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Contraseña
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <Lock className="w-4 h-4" />
                    </div>
                    <input
                      id="reg-password"
                      type="password"
                      autoComplete="new-password"
                      value={registerPassword}
                      onChange={(e) => { setRegisterPassword(e.target.value); clearAuthError(); }}
                      placeholder="Mínimo 6 caracteres"
                      className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50/50 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:bg-white"
                      required
                    />
                  </div>
                </div>

                <button
                  id="btn-register-submit"
                  type="submit"
                  disabled={submitLoading}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white text-xs font-bold rounded-lg shadow-md shadow-indigo-100 transition flex items-center justify-center"
                >
                  {submitLoading ? "Registrando..." : "Registrarse"}
                </button>
              </form>

              <div className="text-center pt-2">
                <p className="text-[11px] text-slate-400">
                  ¿Ya tienes cuenta?{" "}
                  <button
                    id="btn-go-login"
                    onClick={() => { setView("teacher-login"); clearAuthError(); }}
                    className="text-indigo-600 font-semibold hover:underline"
                  >
                    Inicia sesión aquí
                  </button>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 4: TEACHER DASHBOARD */}
        {currentView === "teacher-dashboard" && (
          <div id="teacher-dashboard-view">
            {activeGroupId ? (
              /* Group details view when a group is open */
              <GroupDetails groupId={activeGroupId} onBack={() => setActiveGroup(null)} />
            ) : (
              /* General Dashboard overview listing groups */
              <div className="space-y-8 animate-fade-in">
                {/* Header info */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white border border-slate-100 p-6 rounded-2xl shadow-sm">
                  <div>
                    <h2 className="text-xl font-bold text-slate-800">Panel de Control: {currentTeacher?.name}</h2>
                    <p className="text-xs text-slate-400 mt-1">Administra tus grupos y consulta la base de datos escolar.</p>
                  </div>
                  <button
                    id="btn-show-create-group"
                    onClick={() => {
                      setShowCreateGroup(!showCreateGroup);
                      setGroupFormError(null);
                    }}
                    className="flex items-center justify-center gap-1.5 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-lg shadow-indigo-100 hover:shadow-indigo-200 transition"
                  >
                    <Plus className="w-4 h-4" />
                    Crear Nuevo Grupo
                  </button>
                </div>

                {/* Group creation panel inline */}
                {showCreateGroup && (
                  <div id="create-group-form" className="bg-white border border-slate-100 rounded-2xl p-6 shadow-md max-w-xl mx-auto space-y-4 animate-slide-up">
                    <div>
                      <h3 className="text-sm font-bold text-slate-800">Crear Nuevo Grupo</h3>
                      <p className="text-xs text-slate-400 mt-0.5">Define el nombre de la clase y el periodo escolar correspondientes.</p>
                    </div>

                    {groupFormError && (
                      <div id="group-form-error" className="bg-red-50 text-red-700 border border-red-100 rounded-lg p-3 text-xs flex items-center gap-1.5">
                        <Info className="w-4 h-4 shrink-0" />
                        <span>{groupFormError}</span>
                      </div>
                    )}

                    <form onSubmit={handleCreateGroupSubmit} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label htmlFor="new-group-name" className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                            Nombre del Grupo (Asignatura)
                          </label>
                          <input
                            id="new-group-name"
                            type="text"
                            value={groupName}
                            onChange={(e) => setGroupName(e.target.value)}
                            placeholder="Ej: Matemáticas 3º B"
                            className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/50 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:bg-white"
                            required
                          />
                        </div>

                        <div>
                          <label htmlFor="new-group-year" className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                            Ciclo Escolar / Periodo
                          </label>
                          <input
                            id="new-group-year"
                            type="text"
                            value={groupYear}
                            onChange={(e) => setGroupYear(e.target.value)}
                            placeholder="Ej: 2025 - 2026"
                            className="w-full text-xs border border-slate-200 rounded-lg px-3 py-2 bg-slate-50/50 focus:outline-none focus:ring-1 focus:ring-indigo-500 focus:bg-white"
                            required
                          />
                        </div>
                      </div>

                      <div className="flex justify-end gap-2 pt-2">
                        <button
                          id="btn-cancel-create-group"
                          type="button"
                          onClick={() => setShowCreateGroup(false)}
                          className="px-4 py-2 border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold rounded-lg transition"
                        >
                          Cancelar
                        </button>
                        <button
                          id="btn-submit-create-group"
                          type="submit"
                          className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg shadow-sm transition"
                        >
                          Crear Grupo
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {/* Groups Grid */}
                <div>
                  <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">Mis Grupos ({groups.length})</h3>

                  {groups.length === 0 ? (
                    <div id="empty-groups-state" className="text-center py-16 bg-white border border-slate-100 rounded-2xl shadow-sm p-6 max-w-md mx-auto space-y-4">
                      <div className="p-4 bg-indigo-50 text-indigo-600 rounded-full inline-block">
                        <BookOpen className="w-8 h-8" />
                      </div>
                      <h4 className="text-sm font-bold text-slate-800">Aún no tienes grupos creados</h4>
                      <p className="text-xs text-slate-400">Comienza haciendo clic en el botón de arriba para crear tu primer grupo escolar y registrar alumnos.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                      {groups.map((group) => (
                        <GroupCard
                          key={group.id}
                          group={group}
                          students={students}
                          onSelect={(id) => setActiveGroup(id)}
                          onDelete={(id) => deleteGroup(id)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* VIEW 5: STUDENT PORTAL (GATE/LOGIN & DASHBOARD REPRODUCED) */}
        {currentView === "student-portal" && <StudentPortal />}
        {currentView === "student-dashboard" && <StudentPortal />}
      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-[#EAE4D9] py-6 mt-12">
        <div className="max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <img src="/icons/mrwhite-logo.svg" alt="MrWHITE" className="w-5 h-5 rounded-full" />
            <span>© 2026 <strong className="text-[#161B26]">Asistencia con <span className="text-[#1B3B6F]">MrWHITE</span></strong>. Diseñado para educadores.</span>
          </div>
          <div className="flex items-center gap-4">
            <button 
              onClick={() => setShowInstallModal(true)} 
              className="text-[#8A6A2C] hover:text-[#1B3B6F] font-bold transition flex items-center gap-1"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Instalar en Celular</span>
            </button>
            <button id="footer-btn-profes" onClick={() => setView("teacher-login")} className="hover:text-[#1B3B6F] font-semibold transition">Docentes</button>
            <button id="footer-btn-alumnos" onClick={() => setView("student-portal")} className="hover:text-[#1B3B6F] font-semibold transition">Alumnos</button>
          </div>
        </div>
      </footer>

      {/* PWA Install Modal */}
      <InstallAppModal isOpen={showInstallModal} onClose={() => setShowInstallModal(false)} />
    </div>
  );
}

// Simple local mini-icon helper component
function XCircleIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={2}
      stroke="currentColor"
      className={className}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.75 9.75l4.5 4.5m0-4.5l-4.5 4.5M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}
