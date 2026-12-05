/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { useDocenteStore } from "../store/docenteStore";
import { Student, Category, Grade, Activity, Attendance } from "../types";
import { Save, HelpCircle, Edit3, ClipboardList, Check, TrendingUp, AlertCircle, LayoutDashboard, CalendarDays, Edit, X, Download, Minus, Filter, Search, RotateCcw, Award, Copy } from "lucide-react";
import { exportGroupReportToExcel } from "../lib/exportExcel";

interface GradesTableProps {
  groupId: string;
}

// Helper to calculate student averages
export function calculateStudentGrades(
  student: Student,
  categories: Category[],
  grades: Grade[],
  attendances: any[] = [],
  requiredAttendancePct: number = 80,
  activities: Activity[] = []
) {
  const validActivityMap = new Map<string, Activity>(activities.map((a) => [a.id, a]));

  const studentGrades = grades.filter((g) => {
    if (g.studentId !== student.id) return false;
    // Exclude grades from deleted activities
    if (g.activityId && !validActivityMap.has(g.activityId)) {
      return false;
    }
    return true;
  });

  const categoryAverages: { [catId: string]: { avg: number; count: number } } = {};

  categories.forEach((cat) => {
    categoryAverages[cat.id] = { avg: 0, count: 0 };
  });

  studentGrades.forEach((g) => {
    // If the grade is tied to an activity, use the activity's current category as source of truth
    let targetCatId = g.categoryId;
    if (g.activityId) {
      const act = validActivityMap.get(g.activityId);
      if (act && act.categoryId) {
        targetCatId = act.categoryId;
      }
    }

    if (categoryAverages[targetCatId]) {
      categoryAverages[targetCatId].avg += g.grade || 0;
      categoryAverages[targetCatId].count += 1;
    }
  });

  let finalGrade = 0;
  let totalWeightUsed = 0;

  categories.forEach((cat) => {
    const data = categoryAverages[cat.id];
    const hasActivities = activities.some((a) => a.categoryId === cat.id);
    
    if (data.count > 0) {
      const avg = data.avg / data.count;
      categoryAverages[cat.id].avg = avg;
      finalGrade += avg * (cat.percentage / 100);
      totalWeightUsed += cat.percentage;
    } else {
      categoryAverages[cat.id].avg = 0;
      if (hasActivities) {
        totalWeightUsed += cat.percentage;
      }
    }
  });
  
  let normalizedFinalGrade = 0;
  if (totalWeightUsed > 0) {
    normalizedFinalGrade = (finalGrade / totalWeightUsed) * 100;
  }

  const roundedGrade = Math.round(normalizedFinalGrade * 10) / 10;
  
  // Deduplicate attendances by unique date
  const uniqueAttendances: Attendance[] = [];
  const seenDates = new Set<string>();
  attendances.forEach((a) => {
    if (a && a.date && !seenDates.has(a.date)) {
      seenDates.add(a.date);
      uniqueAttendances.push(a);
    }
  });

  const totalClasses = uniqueAttendances.length;
  let hasDerecho = true;
  let attendancePct = 100;
  let presentClasses = 0;
  let presentCountOnly = 0;
  let justifiedClasses = 0;
  let absentClasses = 0;
  const absentDates: string[] = [];

  const threshold = typeof requiredAttendancePct === "number" && !isNaN(requiredAttendancePct)
    ? requiredAttendancePct
    : 80;

  if (totalClasses > 0) {
    uniqueAttendances.forEach((a) => {
      const status = a.records && a.records[student.id];
      if (status === "justified") {
        justifiedClasses++;
        presentClasses++; // Justified counts towards attendance threshold
      } else if (status === true || status === "present") {
        presentCountOnly++;
        presentClasses++;
      } else {
        absentClasses++;
        absentDates.push(a.date);
      }
    });

    attendancePct = Number(((presentClasses / totalClasses) * 100).toFixed(1));

    // Apply "Sin Derecho" condition if minimum attendance threshold is set
    if (threshold > 0) {
      hasDerecho = attendancePct >= threshold;
    } else {
      hasDerecho = true;
    }
  }

  // Apply manual overrides if present
  let effectiveGrade = student.manualFinalGrade !== undefined && student.manualFinalGrade !== null ? student.manualFinalGrade : roundedGrade;
  
  let isPassed = effectiveGrade >= 60;
  let statusText = !hasDerecho ? "Sin Derecho" : (isPassed ? "Aprobado" : "Reprobado");
  
  if (student.manualStatus) {
    statusText = student.manualStatus;
    isPassed = statusText === "Aprobado";
    if (statusText === "Sin Derecho" || statusText === "SD") {
      hasDerecho = false;
    }
  }

  return {
    categoryAverages,
    calculatedGrade: roundedGrade,
    finalGrade: effectiveGrade,
    isPassed,
    hasDerecho,
    attendancePct,
    presentClasses,
    presentCountOnly,
    justifiedClasses,
    absentClasses,
    absentDates,
    totalClasses,
    statusText,
    isOverridden: (student.manualFinalGrade !== undefined && student.manualFinalGrade !== null) || !!student.manualStatus
  };
}

// Wrapper with synchronized top horizontal scrollbar + bounded vertical scroll for sticky headers/columns
function SyncedScrollTable({ children }: { children: React.ReactNode }) {
  const topScrollRef = React.useRef<HTMLDivElement>(null);
  const tableScrollRef = React.useRef<HTMLDivElement>(null);
  const syncingRef = React.useRef<"top" | "bottom" | null>(null);
  const [scrollWidth, setScrollWidth] = React.useState(0);
  const [hasOverflow, setHasOverflow] = React.useState(false);

  React.useEffect(() => {
    const tableContainer = tableScrollRef.current;
    if (!tableContainer) return;

    const updateDimensions = () => {
      const sw = tableContainer.scrollWidth;
      const cw = tableContainer.clientWidth;
      setScrollWidth(sw);
      setHasOverflow(sw > cw + 2);
    };

    updateDimensions();

    const observer = new ResizeObserver(updateDimensions);
    observer.observe(tableContainer);
    const tableEl = tableContainer.querySelector("table");
    if (tableEl) observer.observe(tableEl);
    window.addEventListener("resize", updateDimensions);

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", updateDimensions);
    };
  }, [children]);

  const handleTopScroll = () => {
    if (syncingRef.current === "bottom") {
      syncingRef.current = null;
      return;
    }
    if (topScrollRef.current && tableScrollRef.current) {
      syncingRef.current = "top";
      tableScrollRef.current.scrollLeft = topScrollRef.current.scrollLeft;
    }
  };

  const handleTableScroll = () => {
    if (syncingRef.current === "top") {
      syncingRef.current = null;
      return;
    }
    if (topScrollRef.current && tableScrollRef.current) {
      syncingRef.current = "bottom";
      topScrollRef.current.scrollLeft = tableScrollRef.current.scrollLeft;
    }
  };

  return (
    <div className="space-y-1.5">
      {hasOverflow && (
        <div
          ref={topScrollRef}
          onScroll={handleTopScroll}
          className="overflow-x-auto overflow-y-hidden rounded-lg bg-slate-100/80 border border-slate-200/80"
          style={{ height: 14 }}
          title="Desliza horizontalmente para ver todas las columnas"
        >
          <div style={{ width: scrollWidth, height: 1 }} />
        </div>
      )}
      <div
        ref={tableScrollRef}
        onScroll={handleTableScroll}
        className="border border-slate-200/80 rounded-xl overflow-auto max-h-[70vh] shadow-sm bg-white relative"
      >
        {children}
      </div>
    </div>
  );
}

export default function GradesTable({ groupId }: GradesTableProps) {
  const groups = useDocenteStore((state) => state.groups);
  const group = groups.find(g => g.id === groupId);
  const allAttendances = useDocenteStore((state) => state.attendances);
  const attendances = React.useMemo(() => allAttendances.filter(a => a.groupId === groupId), [allAttendances, groupId]);
  
  const allStudents = useDocenteStore((state) => state.students);
  const students = React.useMemo(() =>
    allStudents.filter((s) => s.groupId === groupId).sort((a, b) => a.name.localeCompare(b.name)),
    [allStudents, groupId]
  );
  const allCategories = useDocenteStore((state) => state.categories);
  const categories = React.useMemo(() =>
    allCategories.filter((c) => c.groupId === groupId),
    [allCategories, groupId]
  );
  const allActivities = useDocenteStore((state) => state.activities);
  const activities = React.useMemo(() => allActivities.filter(a => a.groupId === groupId), [allActivities, groupId]);
  const grades = useDocenteStore((state) => state.grades);
  const saveGrade = useDocenteStore((state) => state.saveGrade);
  const updateStudentOverride = useDocenteStore((state) => state.updateStudentOverride);

  const [activeTab, setActiveTab] = useState<"dashboard" | "matrix" | "final" | "attendance" | "activities">("dashboard");
  const [roundFinalGrades, setRoundFinalGrades] = useState<boolean>(false);
  const [showSDInFinal, setShowSDInFinal] = useState<boolean>(true);
  const [copiedFinalList, setCopiedFinalList] = useState<boolean>(false);

  // Edit Override State
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inlineEditGrade, setInlineEditGrade] = useState<string>("");
  const [savedOverrideId, setSavedOverrideId] = useState<string | null>(null);
  const isCommittingRef = React.useRef(false);

  const startInlineEdit = (student: Student, calculatedGrade: number) => {
    isCommittingRef.current = false;
    setInlineEditId(student.id);
    setInlineEditGrade(
      student.manualFinalGrade !== undefined && student.manualFinalGrade !== null
        ? student.manualFinalGrade.toString()
        : calculatedGrade.toString()
    );
  };

  const commitInlineGrade = async (student: Student) => {
    if (isCommittingRef.current) return;
    isCommittingRef.current = true;

    const trimmed = inlineEditGrade.trim();
    let val: number | null = null;
    if (trimmed !== "") {
      const parsed = parseFloat(trimmed);
      if (!Number.isNaN(parsed)) {
        val = Math.max(0, Math.min(100, Math.round(parsed * 10) / 10));
      } else {
        setInlineEditId(null);
        return;
      }
    }

    setInlineEditId(null);
    try {
      await updateStudentOverride(student.id, val, student.manualStatus ?? null);
      setSavedOverrideId(student.id);
      setTimeout(() => {
        setSavedOverrideId((prev) => (prev === student.id ? null : prev));
      }, 1500);
    } catch (err) {
      console.error("No se pudo guardar el promedio manual:", err);
      alert("No se pudo guardar el cambio en el promedio. Verifica tu conexión e intenta de nuevo.");
    }
  };

  // Filtering state
  const [attendanceMonth, setAttendanceMonth] = useState<string>("all");
  const [activitiesCategory, setActivitiesCategory] = useState<string>(categories[0]?.id || "");
  const [statusFilters, setStatusFilters] = useState<Array<"Aprobado" | "Reprobado" | "SD">>([]);
  const [matrixSearch, setMatrixSearch] = useState<string>("");

  React.useEffect(() => {
    if (categories.length > 0 && !categories.some((c) => c.id === activitiesCategory)) {
      setActivitiesCategory(categories[0].id);
    } else if (categories.length === 0 && activitiesCategory !== "") {
      setActivitiesCategory("");
    }
  }, [categories, activitiesCategory]);

  const toggleStatusFilter = (status: "Aprobado" | "Reprobado" | "SD") => {
    setStatusFilters((prev) => {
      if (prev.includes(status)) {
        return prev.filter((s) => s !== status);
      }
      // Selecting the 3rd category means showing all -> reset to "Todos"
      if (prev.length >= 2) {
        return [];
      }
      return [...prev, status];
    });
  };

  const getNormalizedStatusKey = (statusText: string): "Aprobado" | "Reprobado" | "SD" => {
    if (statusText === "Aprobado") return "Aprobado";
    if (statusText === "Sin Derecho" || statusText === "SD") return "SD";
    return "Reprobado";
  };

  // Derived Attendance Data
  const uniqueGroupAttendances = React.useMemo(() => {
    const map = new Map<string, Attendance>();
    attendances.forEach((a) => {
      if (a && a.date) {
        map.set(a.date, a);
      }
    });
    return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
  }, [attendances]);

  const allGroupDates = React.useMemo(() => uniqueGroupAttendances.map(a => a.date), [uniqueGroupAttendances]);
  const availableMonths = React.useMemo(() => Array.from(new Set(allGroupDates.map(d => d.substring(0, 7)))).sort().reverse(), [allGroupDates]);
  const filteredAttendances = React.useMemo(() => uniqueGroupAttendances.filter(a => attendanceMonth === "all" || a.date.startsWith(attendanceMonth)), [uniqueGroupAttendances, attendanceMonth]);
  const uniqueDates = React.useMemo(() => Array.from(new Set(filteredAttendances.map(a => a.date))).sort(), [filteredAttendances]);

  // Derived Activities Data
  const filteredActivities = React.useMemo(() => activities.filter(a => a.categoryId === activitiesCategory), [activities, activitiesCategory]);

  const totalPercentage = React.useMemo(() => categories.reduce((sum, cat) => sum + cat.percentage, 0), [categories]);

  // Group metrics
  const groupResults = React.useMemo(() => students.map(s => calculateStudentGrades(s, categories, grades, uniqueGroupAttendances, group?.requiredAttendancePercentage ?? 80, activities)), [students, categories, grades, uniqueGroupAttendances, group?.requiredAttendancePercentage, activities]);

  const filteredStudentRows = React.useMemo(() => {
    const paired = students.map((student, idx) => ({
      student,
      results: groupResults[idx] || calculateStudentGrades(student, categories, grades, uniqueGroupAttendances, group?.requiredAttendancePercentage ?? 80, activities),
    }));
    const queryText = matrixSearch.trim().toLowerCase();
    return paired.filter(({ student, results }) => {
      const matchesStatus =
        statusFilters.length === 0 || statusFilters.includes(getNormalizedStatusKey(results.statusText));
      const matchesSearch =
        !queryText ||
        student.name.toLowerCase().includes(queryText) ||
        student.matricula.toLowerCase().includes(queryText);
      return matchesStatus && matchesSearch;
    });
  }, [students, groupResults, statusFilters, matrixSearch, categories, grades, uniqueGroupAttendances, group?.requiredAttendancePercentage, activities]);
  
  const totalStudents = students.length;
  const approvedCount = React.useMemo(() => groupResults.filter(r => r.statusText === "Aprobado").length, [groupResults]);
  const failedCount = React.useMemo(() => groupResults.filter(r => r.statusText === "Reprobado").length, [groupResults]);
  const sdCount = React.useMemo(() => groupResults.filter(r => r.statusText === "Sin Derecho" || r.statusText === "SD").length, [groupResults]);
  
  const avgFinalGrade = totalStudents > 0 
    ? (groupResults.reduce((acc, r) => acc + r.finalGrade, 0) / totalStudents).toFixed(1)
    : "0";
    
  const avgAttendance = React.useMemo(() => {
    if (totalStudents === 0 || allGroupDates.length === 0) return "0.0";
    const totalPresent = groupResults.reduce((acc, r) => acc + (r.presentClasses || 0), 0);
    const totalExpected = totalStudents * allGroupDates.length;
    if (totalExpected === 0) return "0.0";
    return ((totalPresent / totalExpected) * 100).toFixed(1);
  }, [totalStudents, allGroupDates.length, groupResults]);

  const exportToExcel = () => {
    exportGroupReportToExcel({
      group,
      students,
      categories,
      grades,
      attendances,
      activities,
    });
  };

  const formatFinalDisplay = (results: ReturnType<typeof calculateStudentGrades>) => {
    const isSD = results.statusText === "Sin Derecho" || results.statusText === "SD";
    if (isSD && showSDInFinal) return "SD";
    return roundFinalGrades ? Math.round(results.finalGrade).toString() : results.finalGrade.toString();
  };

  const handleCopyFinalList = async () => {
    const lines = filteredStudentRows.map(({ student, results }) => {
      return `${student.name}\t${formatFinalDisplay(results)}`;
    });
    const text = `Alumno\tCalificación Final\n${lines.join("\n")}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFinalList(true);
      setTimeout(() => setCopiedFinalList(false), 2200);
    } catch {
      alert("No se pudo copiar automáticamente al portapapeles.");
    }
  };

  const exportFinalOnlyExcel = async () => {
    const XLSX = await import("xlsx");
    const rows = filteredStudentRows.map(({ student, results }) => ({
      Alumno: student.name,
      "Asistencia (%)": allGroupDates.length === 0 ? "—" : `${results.attendancePct.toFixed(1)}%`,
      Asistencias: results.presentClasses,
      Faltas: results.absentClasses,
      "Calificación Final": formatFinalDisplay(results),
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = [{ wch: 36 }, { wch: 16 }, { wch: 13 }, { wch: 10 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, ws, "Calificación Final");
    const safeGroupName = (group?.name || "Grupo").replace(/[\\/:*?"<>|]/g, "_");
    XLSX.writeFile(wb, `Calificacion_Final_${safeGroupName}.xlsx`);
  };

  return (
    <div id="grades-table-root" className="bg-white rounded-2xl border border-[#EAE4D9] shadow-sm p-4 sm:p-6 max-w-6xl mx-auto">
      {/* Header tabs */}
      <div className="flex flex-col gap-4 border-b border-[#EAE4D9] pb-4 mb-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-lg font-extrabold text-[#161B26]">Resultados del Grupo</h3>
            <p className="text-xs sm:text-sm text-slate-500">Visualiza el avance ponderado, calificación final, asistencias y dashboard.</p>
          </div>
          <button 
            onClick={exportToExcel}
            className="flex justify-center items-center gap-2 px-4 py-2 bg-[#E6F7F5] text-[#0F766E] hover:bg-[#d3f0ec] border border-[#0F766E]/15 text-xs font-bold rounded-full transition shrink-0"
          >
            <Download className="w-4 h-4" />
            Exportar Excel Completo
          </button>
        </div>

        <div className="flex overflow-x-auto bg-[#FAF8F5] border border-[#EAE4D9] p-1 rounded-xl gap-1">
          <button
            onClick={() => setActiveTab("dashboard")}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition shrink-0 ${
              activeTab === "dashboard" ? "bg-[#1B3B6F] text-white shadow-xs" : "text-slate-600 hover:text-[#1B3B6F] hover:bg-white/70"
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>Dashboard</span>
          </button>
          <button
            onClick={() => setActiveTab("matrix")}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition shrink-0 ${
              activeTab === "matrix" ? "bg-[#1B3B6F] text-white shadow-xs" : "text-slate-600 hover:text-[#1B3B6F] hover:bg-white/70"
            }`}
          >
            <ClipboardList className="w-3.5 h-3.5" />
            <span>Calificaciones</span>
          </button>
          <button
            id="subtab-calificacion-final"
            onClick={() => setActiveTab("final")}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition shrink-0 ${
              activeTab === "final" ? "bg-[#1B3B6F] text-white shadow-xs" : "text-[#8A6A2C] bg-[#F7F1E3]/70 hover:bg-[#F7F1E3]"
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            <span>Calificación Final</span>
          </button>
          <button
            onClick={() => setActiveTab("activities")}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition shrink-0 ${
              activeTab === "activities" ? "bg-[#1B3B6F] text-white shadow-xs" : "text-slate-600 hover:text-[#1B3B6F] hover:bg-white/70"
            }`}
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>Actividades</span>
          </button>
          <button
            onClick={() => setActiveTab("attendance")}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition shrink-0 ${
              activeTab === "attendance" ? "bg-[#1B3B6F] text-white shadow-xs" : "text-slate-600 hover:text-[#1B3B6F] hover:bg-white/70"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Asistencias Detalle</span>
          </button>
        </div>
      </div>

      {/* TAB: DASHBOARD */}
      {activeTab === "dashboard" && (
        <div className="space-y-6 animate-fade-in">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4">
              <div className="text-indigo-600 text-xs font-bold uppercase tracking-wider mb-1">Promedio Grupo</div>
              <div className="text-3xl font-black text-indigo-900">{avgFinalGrade}</div>
            </div>
            <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4">
              <div className="text-emerald-600 text-xs font-bold uppercase tracking-wider mb-1">Asistencia Global</div>
              <div className="text-3xl font-black text-emerald-900">
                {allGroupDates.length === 0 ? "—" : `${avgAttendance}%`}
              </div>
              <div className="text-[10px] font-semibold text-emerald-600/80 mt-1">
                {allGroupDates.length === 0
                  ? "Sin sesiones registradas"
                  : `${allGroupDates.length} ${allGroupDates.length === 1 ? "sesión registrada" : "sesiones registradas"}`}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setStatusFilters(["Aprobado"]);
                setActiveTab("matrix");
              }}
              className="text-left bg-blue-50 hover:bg-blue-100/70 border border-blue-100 rounded-xl p-4 transition cursor-pointer"
              title="Ver solo aprobados en Calificaciones"
            >
              <div className="text-blue-600 text-xs font-bold uppercase tracking-wider mb-1">Aprobados</div>
              <div className="text-3xl font-black text-blue-900">{approvedCount} <span className="text-sm font-medium text-blue-600/70">/ {totalStudents}</span></div>
              <div className="text-[10px] font-semibold text-blue-500 mt-1">{totalStudents > 0 ? Math.round((approvedCount / totalStudents) * 100) : 0}% del grupo</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilters(["Reprobado"]);
                setActiveTab("matrix");
              }}
              className="text-left bg-rose-50 hover:bg-rose-100/70 border border-rose-100 rounded-xl p-4 transition cursor-pointer"
              title="Ver solo reprobados en Calificaciones"
            >
              <div className="text-rose-600 text-xs font-bold uppercase tracking-wider mb-1">Reprobados</div>
              <div className="text-3xl font-black text-rose-900">{failedCount} <span className="text-sm font-medium text-rose-600/70">/ {totalStudents}</span></div>
              <div className="text-[10px] font-semibold text-rose-500 mt-1">{totalStudents > 0 ? Math.round((failedCount / totalStudents) * 100) : 0}% del grupo</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setStatusFilters(["SD"]);
                setActiveTab("matrix");
              }}
              className="text-left bg-rose-50 hover:bg-rose-100/70 border border-rose-200 rounded-xl p-4 transition cursor-pointer"
              title="Ver solo Sin Derecho (SD) en Calificaciones"
            >
              <div className="text-rose-700 text-xs font-bold uppercase tracking-wider mb-1">Sin Derecho (SD)</div>
              <div className="text-3xl font-black text-rose-900">{sdCount} <span className="text-sm font-medium text-rose-600/70">/ {totalStudents}</span></div>
              <div className="text-[10px] font-semibold text-rose-600 mt-1">{totalStudents > 0 ? Math.round((sdCount / totalStudents) * 100) : 0}% del grupo</div>
            </button>
          </div>

          {/* Quick Navigation Strip from Dashboard */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-[#FAF8F5] border border-[#EAE4D9] rounded-xl p-4">
            <div>
              <div className="text-xs font-extrabold text-[#161B26]">Acceso rápido para subir calificaciones</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Toca cualquier tarjeta de arriba para filtrar por estatus o abre la lista limpia de solo Alumno y Calificación Final.
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab("final")}
                className="flex items-center justify-center gap-1.5 px-4 py-2 bg-[#1B3B6F] hover:bg-[#152F59] text-white text-xs font-bold rounded-full shadow-xs transition active:scale-95"
              >
                <Award className="w-3.5 h-3.5 text-[#D4A039]" />
                <span>Ver Calificación Final</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setStatusFilters([]);
                  setActiveTab("matrix");
                }}
                className="flex items-center justify-center gap-1.5 px-4 py-2 bg-white hover:bg-slate-50 text-[#161B26] border border-[#EAE4D9] text-xs font-bold rounded-full transition"
              >
                <ClipboardList className="w-3.5 h-3.5 text-[#1B3B6F]" />
                <span>Tabla Completa</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB: CALIFICACIÓN FINAL (SÓLO ALUMNO Y CALIFICACIÓN FINAL) */}
      {activeTab === "final" && (
        <div className="animate-fade-in space-y-4 max-w-3xl mx-auto">
          {/* Compact Controls Bar */}
          <div className="bg-[#FAF8F5] border border-[#EAE4D9] rounded-xl p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-extrabold text-[#161B26] flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-[#D4A039]" />
                  <span>Lista Rápida de Calificación Final</span>
                </h4>
                <p className="text-[11px] text-slate-500">
                  Vista simplificada con solo alumno y calificación final para capturar actas sin distracciones.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyFinalList}
                  disabled={filteredStudentRows.length === 0}
                  className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-full border transition active:scale-95 disabled:opacity-50 ${
                    copiedFinalList
                      ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                      : "bg-white hover:bg-slate-50 border-[#EAE4D9] text-[#161B26]"
                  }`}
                  title="Copiar lista (Alumno y Calificación) para pegar en Excel o actas"
                >
                  {copiedFinalList ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5 text-[#1B3B6F]" />}
                  <span>{copiedFinalList ? "¡Copiado!" : "Copiar lista"}</span>
                </button>
                <button
                  type="button"
                  onClick={exportFinalOnlyExcel}
                  disabled={filteredStudentRows.length === 0}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-[#1B3B6F] hover:bg-[#152F59] text-white text-xs font-bold rounded-full shadow-xs transition active:scale-95 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Excel solo finales</span>
                </button>
              </div>
            </div>

            {/* Search + Display Toggles + Status Pills */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={matrixSearch}
                  onChange={(e) => setMatrixSearch(e.target.value)}
                  placeholder="Buscar alumno..."
                  className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-[#EAE4D9] rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
                {matrixSearch && (
                  <button
                    type="button"
                    onClick={() => setMatrixSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#EAE4D9] rounded-lg text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={roundFinalGrades}
                    onChange={(e) => setRoundFinalGrades(e.target.checked)}
                    className="rounded text-[#1B3B6F] focus:ring-[#1B3B6F]"
                  />
                  <span>Redondear enteros</span>
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#EAE4D9] rounded-lg text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showSDInFinal}
                    onChange={(e) => setShowSDInFinal(e.target.checked)}
                    className="rounded text-[#1B3B6F] focus:ring-[#1B3B6F]"
                  />
                  <span>Mostrar "SD"</span>
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#EAE4D9]/70">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setStatusFilters([])}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                    statusFilters.length === 0
                      ? "bg-[#1B3B6F] text-white border-[#1B3B6F]"
                      : "bg-white text-slate-600 border-[#EAE4D9] hover:bg-slate-100"
                  }`}
                >
                  Todos ({totalStudents})
                </button>
                <button
                  type="button"
                  onClick={() => toggleStatusFilter("Aprobado")}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                    statusFilters.includes("Aprobado")
                      ? "bg-emerald-600 text-white border-emerald-600"
                      : "bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                  }`}
                >
                  Aprobados ({approvedCount})
                </button>
                <button
                  type="button"
                  onClick={() => toggleStatusFilter("Reprobado")}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                    statusFilters.includes("Reprobado")
                      ? "bg-rose-600 text-white border-rose-600"
                      : "bg-white text-rose-700 border-rose-200 hover:bg-rose-50"
                  }`}
                >
                  Reprobados ({failedCount})
                </button>
                <button
                  type="button"
                  onClick={() => toggleStatusFilter("SD")}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition ${
                    statusFilters.includes("SD")
                      ? "bg-red-700 text-white border-red-700"
                      : "bg-white text-red-700 border-red-200 hover:bg-red-50"
                  }`}
                >
                  SD ({sdCount})
                </button>
              </div>
              <span className="text-[11px] text-slate-500">
                Mostrando <strong className="text-slate-800">{filteredStudentRows.length}</strong> de{" "}
                <strong className="text-slate-800">{totalStudents}</strong>
              </span>
            </div>
          </div>

          {/* Ultra-clean Table: Alumno, Asistencia & Calificación Final */}
          <div className="border border-[#EAE4D9] rounded-2xl overflow-auto max-h-[70vh] shadow-xs bg-white">
            <table className="w-full text-left border-separate border-spacing-0">
              <thead>
                <tr>
                  <th className="sticky top-0 z-20 bg-[#FAF8F5] border-b border-[#EAE4D9] px-3 sm:px-4 py-3 text-[11px] font-bold text-slate-400 uppercase tracking-wider w-10 text-center">
                    #
                  </th>
                  <th className="sticky top-0 z-20 bg-[#FAF8F5] border-b border-[#EAE4D9] px-3 sm:px-4 py-3 text-xs font-extrabold text-[#161B26] uppercase tracking-wider">
                    Alumno
                  </th>
                  <th className="sticky top-0 z-20 bg-[#FAF8F5] border-b border-[#EAE4D9] px-3 sm:px-4 py-3 text-xs font-extrabold text-slate-600 uppercase tracking-wider text-center w-32">
                    Asistencia
                  </th>
                  <th className="sticky top-0 z-20 bg-[#F0F4FA] border-b border-[#EAE4D9] px-4 sm:px-5 py-3 text-xs font-extrabold text-[#1B3B6F] uppercase tracking-wider text-right w-36 sm:w-44">
                    Calificación Final
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudentRows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-10 text-center text-sm text-slate-400">
                      {totalStudents === 0
                        ? "No hay alumnos registrados en este grupo."
                        : "No hay alumnos que coincidan con el filtro."}
                    </td>
                  </tr>
                ) : (
                  filteredStudentRows.map(({ student, results }, index) => {
                    const isSD = results.statusText === "Sin Derecho" || results.statusText === "SD";
                    const displayValue = formatFinalDisplay(results);
                    const isApproved = results.statusText === "Aprobado";

                    return (
                      <tr key={`final-${student.id}`} className="hover:bg-[#FAF8F5] transition">
                        <td className="px-3 sm:px-4 py-3 text-xs font-mono text-slate-400 text-center border-b border-slate-100">
                          {index + 1}
                        </td>
                        <td className="px-3 sm:px-4 py-3 border-b border-slate-100">
                          <div className="font-bold text-sm text-[#161B26] leading-snug">
                            {student.name}
                          </div>
                        </td>
                        <td className="px-3 sm:px-4 py-2.5 text-center border-b border-slate-100">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-xs font-bold tabular-nums ${
                              allGroupDates.length === 0
                                ? "text-slate-400 font-normal"
                                : results.hasDerecho
                                ? "text-emerald-700 bg-emerald-50"
                                : "text-rose-700 bg-rose-100 font-extrabold ring-1 ring-rose-300"
                            }`}
                          >
                            {allGroupDates.length === 0 ? "—" : `${results.attendancePct.toFixed(1)}%`}
                          </span>
                          {allGroupDates.length > 0 && (
                            <div className="flex flex-col text-[10px] leading-tight font-medium mt-0.5">
                              <span className="text-slate-500">
                                {results.presentClasses}/{results.totalClasses} asist.
                              </span>
                              <span className={results.absentClasses > 0 ? "text-rose-600 font-bold" : "text-slate-400"}>
                                {results.absentClasses} {results.absentClasses === 1 ? "falta" : "faltas"}
                                {results.justifiedClasses > 0 && ` (${results.justifiedClasses} just.)`}
                              </span>
                            </div>
                          )}
                        </td>
                        <td
                          className="px-4 sm:px-5 py-3 text-right border-b border-slate-100 cursor-pointer"
                          title="Clic para editar calificación final manualmente"
                          onClick={() => {
                            if (inlineEditId !== student.id) {
                              startInlineEdit(student, results.calculatedGrade);
                            }
                          }}
                        >
                          {inlineEditId === student.id ? (
                            <div className="flex justify-end" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                max="100"
                                autoFocus
                                className="w-20 p-1.5 text-center font-bold border border-[#1B3B6F] bg-white rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1B3B6F]/30"
                                value={inlineEditGrade}
                                onChange={(e) => setInlineEditGrade(e.target.value)}
                                onBlur={() => commitInlineGrade(student)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    commitInlineGrade(student);
                                  } else if (e.key === "Escape") {
                                    isCommittingRef.current = true;
                                    setInlineEditId(null);
                                  }
                                }}
                              />
                            </div>
                          ) : (
                            <div className="inline-flex items-center gap-2">
                              {savedOverrideId === student.id && (
                                <Check className="w-4 h-4 text-emerald-500" />
                              )}
                              <span
                                className={`inline-block min-w-[64px] text-center px-3 py-1 rounded-xl text-base font-extrabold tabular-nums ${
                                  isSD && showSDInFinal
                                    ? "bg-rose-100 text-rose-800 border border-rose-300"
                                    : isApproved
                                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                    : "bg-rose-50 text-rose-700 border border-rose-200"
                                }`}
                              >
                                {displayValue}
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: CALIFICACIONES (MATRIX) */}
      {activeTab === "matrix" && (
        <div className="animate-fade-in">
          {totalPercentage !== 100 && (
            <div className="flex items-center gap-2.5 bg-amber-50 text-amber-700 border border-amber-100 rounded-lg p-3 text-xs mb-4">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Atención: Las ponderaciones suman <strong>{totalPercentage}%</strong> en lugar de <strong>100%</strong>.
              </span>
            </div>
          )}

          {/* Status Multi-Filter Bar (1 or up to 2 categories) + Search */}
          <div className="flex flex-col gap-3 bg-slate-50 border border-slate-100 rounded-xl p-3 mb-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600 mr-1">
                  <Filter className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Filtrar estatus</span>
                  <span className="text-[10px] font-normal text-slate-400">(1 o 2):</span>
                </div>

                <button
                  type="button"
                  onClick={() => setStatusFilters([])}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition border ${
                    statusFilters.length === 0
                      ? "bg-slate-800 text-white border-slate-800 shadow-sm"
                      : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  Todos ({totalStudents})
                </button>

                <button
                  type="button"
                  onClick={() => toggleStatusFilter("Aprobado")}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition border flex items-center gap-1.5 ${
                    statusFilters.includes("Aprobado")
                      ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                      : "bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                  }`}
                >
                  {statusFilters.includes("Aprobado") && <Check className="w-3 h-3" />}
                  <span>Aprobados ({approvedCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleStatusFilter("Reprobado")}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition border flex items-center gap-1.5 ${
                    statusFilters.includes("Reprobado")
                      ? "bg-rose-600 text-white border-rose-600 shadow-sm"
                      : "bg-white text-rose-700 border-rose-200 hover:bg-rose-50"
                  }`}
                >
                  {statusFilters.includes("Reprobado") && <Check className="w-3 h-3" />}
                  <span>Reprobados ({failedCount})</span>
                </button>

                <button
                  type="button"
                  onClick={() => toggleStatusFilter("SD")}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition border flex items-center gap-1.5 ${
                    statusFilters.includes("SD")
                      ? "bg-red-700 text-white border-red-700 shadow-sm"
                      : "bg-white text-red-700 border-red-200 hover:bg-red-50"
                  }`}
                >
                  {statusFilters.includes("SD") && <Check className="w-3 h-3" />}
                  <span>Sin Derecho / SD ({sdCount})</span>
                </button>
              </div>

              <div className="flex items-center justify-between md:justify-end gap-3 text-xs text-slate-500">
                <span>
                  Mostrando <strong className="text-slate-800">{filteredStudentRows.length}</strong> de{" "}
                  <strong className="text-slate-800">{totalStudents}</strong>
                </span>
                {(statusFilters.length > 0 || matrixSearch.trim() !== "") && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilters([]);
                      setMatrixSearch("");
                    }}
                    className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline flex items-center gap-0.5"
                  >
                    <X className="w-3 h-3" />
                    Limpiar
                  </button>
                )}
              </div>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={matrixSearch}
                onChange={(e) => setMatrixSearch(e.target.value)}
                placeholder="Buscar alumno por nombre o matrícula..."
                className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
              />
              {matrixSearch && (
                <button
                  type="button"
                  onClick={() => setMatrixSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  title="Limpiar búsqueda"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <SyncedScrollTable>
            <table className="w-full text-left text-xs text-slate-600 border-separate border-spacing-0 min-w-[700px]">
              <thead className="text-slate-500 font-semibold">
                <tr>
                  <th className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 px-4 py-3.5 w-24">Matrícula</th>
                  <th className="sticky top-0 left-0 z-30 bg-slate-50 border-b border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] px-4 py-3.5 min-w-[175px] max-w-[220px]">Alumno</th>
                  {categories.map((cat) => (
                    <th key={cat.id} className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 px-4 py-3.5 text-center font-semibold">
                      <div>{cat.name}</div>
                      <div className="text-[10px] text-slate-400 font-normal">Pond: {cat.percentage}%</div>
                    </th>
                  ))}
                  <th className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 px-4 py-3.5 text-center font-bold text-slate-500 w-24">Asistencia</th>
                  <th className="sticky top-0 z-20 bg-indigo-50 border-b border-slate-200 px-4 py-3.5 text-center font-bold text-indigo-950 w-28">
                    Promedio Final
                  </th>
                  <th className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 px-4 py-3.5 text-center w-36">Estatus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudentRows.length === 0 ? (
                  <tr>
                    <td colSpan={5 + categories.length} className="px-4 py-10 text-center text-slate-400">
                      <div className="flex flex-col items-center gap-2">
                        <span className="text-sm font-semibold text-slate-500">
                          {totalStudents === 0
                            ? "No hay alumnos registrados en este grupo."
                            : "No hay alumnos con el estatus seleccionado."}
                        </span>
                        {statusFilters.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setStatusFilters([])}
                            className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-lg transition"
                          >
                            Mostrar todos los alumnos
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                filteredStudentRows.map(({ student, results }) => {
                  return (
                    <tr key={student.id} className="group hover:bg-slate-50 transition">
                      <td className="px-4 py-3 font-mono font-medium text-slate-500 border-b border-slate-100">{student.matricula}</td>
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-b border-r border-slate-100 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] px-4 py-3 font-semibold text-slate-800 min-w-[175px] max-w-[220px]">
                        {student.name}
                        {results.isOverridden && <span className="ml-2 inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 text-[9px] font-bold">Editado M.</span>}
                      </td>
                      {categories.map((cat) => {
                        const avgVal = results.categoryAverages[cat.id]?.avg || 0;
                        const count = results.categoryAverages[cat.id]?.count || 0;
                        return (
                          <td key={cat.id} className="px-4 py-3 text-center">
                            {count > 0 ? (
                              <div className="flex flex-col">
                                <span className="font-bold text-slate-800">{avgVal.toFixed(1)}</span>
                                <span className="text-[9px] text-slate-400">({count} act)</span>
                              </div>
                            ) : (
                              <span className="text-slate-300">-</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-4 py-3 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded font-bold ${
                          allGroupDates.length === 0
                            ? 'text-slate-400 font-normal'
                            : results.hasDerecho
                            ? 'text-emerald-700 bg-emerald-50'
                            : 'text-rose-700 bg-rose-100 font-extrabold ring-1 ring-rose-300'
                        }`}>
                          {allGroupDates.length === 0 ? "—" : `${results.attendancePct.toFixed(1)}%`}
                        </span>
                        {allGroupDates.length > 0 && (
                          <div className="flex flex-col text-[10px] font-medium mt-0.5">
                            <span className="text-slate-500">{results.presentClasses}/{results.totalClasses} asist.</span>
                            <span className={results.absentClasses > 0 ? "text-rose-600 font-bold" : "text-slate-400"}>
                              {results.absentClasses} {results.absentClasses === 1 ? "falta" : "faltas"}
                              {results.justifiedClasses > 0 && ` (${results.justifiedClasses} just.)`}
                            </span>
                            {!results.hasDerecho && (
                              <span className="text-rose-600 font-bold text-[9px] mt-0.5">
                                (Mín. {group?.requiredAttendancePercentage ?? 80}%)
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td 
                        className="px-4 py-3 text-center font-bold bg-indigo-50/10 text-indigo-700 text-sm cursor-pointer hover:bg-indigo-50 transition"
                        title="Clic o doble clic para editar el promedio manualmente (deja vacío para volver a automático)"
                        onClick={() => {
                          if (inlineEditId !== student.id) {
                            startInlineEdit(student, results.calculatedGrade);
                          }
                        }}
                      >
                        {inlineEditId === student.id ? (
                          <div
                            className="flex items-center justify-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input 
                              type="number"
                              step="0.1"
                              min="0"
                              max="100"
                              autoFocus
                              className="w-16 p-1 text-center border border-indigo-400 bg-white rounded text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                              value={inlineEditGrade}
                              onChange={e => setInlineEditGrade(e.target.value)}
                              onBlur={() => commitInlineGrade(student)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  commitInlineGrade(student);
                                } else if (e.key === "Escape") {
                                  isCommittingRef.current = true;
                                  setInlineEditId(null);
                                }
                              }}
                            />
                          </div>
                        ) : (
                          <div className="flex flex-col items-center group">
                            <div className="flex items-center gap-1">
                              <span>{results.finalGrade}</span>
                              {savedOverrideId === student.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Edit3 className="w-3 h-3 text-indigo-300 group-hover:text-indigo-600 transition" />
                              )}
                            </div>
                            {student.manualFinalGrade !== undefined && student.manualFinalGrade !== null && (
                              <div className="flex items-center gap-1 mt-0.5">
                                <span className="text-[9px] text-indigo-500 leading-none font-semibold">Manual</span>
                                <button
                                  type="button"
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    try {
                                      await updateStudentOverride(student.id, null, student.manualStatus ?? null);
                                    } catch (err) {
                                      console.error("Error restaurando promedio automático:", err);
                                    }
                                  }}
                                  className="text-slate-400 hover:text-rose-600 transition"
                                  title="Restaurar promedio automático"
                                >
                                  <RotateCcw className="w-2.5 h-2.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <select 
                          value={student.manualStatus || ""}
                          onChange={async (e) => {
                            const val = e.target.value === "" ? null : e.target.value as any;
                            try {
                              await updateStudentOverride(student.id, student.manualFinalGrade ?? null, val);
                            } catch (err) {
                              console.error("No se pudo guardar el estatus manual:", err);
                              alert("No se pudo guardar el cambio de estatus. Intenta de nuevo.");
                            }
                          }}
                          className={`inline-flex items-center pl-2.5 pr-6 py-1 rounded-full text-xs font-bold shadow-sm appearance-none outline-none cursor-pointer text-center bg-no-repeat w-full max-w-[125px] ${
                            results.statusText === "Aprobado"
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              : (results.statusText === "Sin Derecho" || results.statusText === "SD")
                              ? "bg-rose-100 text-rose-800 border border-rose-300 font-extrabold"
                              : "bg-rose-50 text-rose-700 border border-rose-200"
                          }`}
                          style={{ backgroundPosition: "right 0.5rem center", backgroundImage: "url(\"data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3e%3cpolyline points='6 9 12 15 18 9'%3e%3c/polyline%3e%3c/svg%3e\")", backgroundSize: "1em" }}
                        >
                          {!student.manualStatus && <option value="">{results.statusText} (Auto)</option>}
                          {student.manualStatus && <option value="">Volver a Auto</option>}
                          <option value="Aprobado">Aprobado</option>
                          <option value="Reprobado">Reprobado</option>
                          <option value="Sin Derecho">Sin Derecho</option>
                          <option value="SD">SD (Sin Derecho)</option>
                        </select>
                      </td>
                    </tr>
                  );
                })
                )}
              </tbody>
            </table>
          </SyncedScrollTable>
        </div>
      )}

      {/* TAB: ASISTENCIAS DETALLE */}
      {activeTab === "attendance" && (
        <div className="animate-fade-in space-y-4">
          <div className="flex justify-between items-center bg-slate-50 p-3 rounded-lg border border-slate-100">
            <div className="text-sm text-slate-600 font-medium">Filtro de Mes</div>
            <select
              value={attendanceMonth}
              onChange={(e) => setAttendanceMonth(e.target.value)}
              className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="all">Todos los meses</option>
              {availableMonths.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <SyncedScrollTable>
            <table className="w-full text-left text-xs text-slate-600 border-separate border-spacing-0 min-w-[800px]">
              <thead className="text-slate-500 font-semibold">
                <tr>
                  <th className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 px-4 py-3.5 w-24">Matrícula</th>
                  <th className="sticky top-0 left-0 z-30 bg-slate-50 border-b border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] px-4 py-3.5 min-w-[165px]">Alumno</th>
                  <th className="sticky top-0 z-20 px-4 py-3.5 text-center font-bold text-slate-800 bg-slate-100 border-b border-r border-slate-200">%</th>
                  <th className="sticky top-0 z-20 px-4 py-3.5 text-center font-bold text-slate-800 bg-slate-100 border-b border-r border-slate-200">Asistencias</th>
                  <th className="sticky top-0 z-20 px-4 py-3.5 text-center font-bold text-slate-800 bg-slate-100 border-b border-r border-slate-200">Faltas</th>
                  <th className="sticky top-0 z-20 px-4 py-3.5 min-w-[120px] bg-slate-100 border-b border-r border-slate-200">Días de Falta</th>
                  <th className="sticky top-0 z-20 px-4 py-3.5 min-w-[150px] bg-slate-100 border-b border-r border-slate-200">Observaciones</th>
                  {uniqueDates.map(d => {
                    const att = filteredAttendances.find(a => a.date === d);
                    const dayObs = att?.dayObservation;
                    return (
                      <th key={d} className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 px-2 py-3.5 text-center font-medium whitespace-nowrap min-w-[50px]">
                        <div className="flex flex-col items-center">
                          <span>{d.substring(5)}</span>
                          {dayObs && (
                            <span 
                              className="mt-0.5 text-[9px] px-1.5 py-0.2 rounded-full bg-indigo-100 text-indigo-800 font-semibold max-w-[70px] truncate cursor-help inline-block"
                              title={`Evento (${d}): ${dayObs}`}
                            >
                              {dayObs}
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((student) => {
                  let presents = 0;
                  let justified = 0;
                  let absents = 0;
                  const absentDays: string[] = [];
                  const studentNotesList: string[] = [];

                  filteredAttendances.forEach(att => {
                    const status = att.records ? att.records[student.id] : false;
                    const note = att.notes ? att.notes[student.id] : undefined;
                    if (note && note.trim()) {
                      studentNotesList.push(`${att.date.substring(5)}: ${note.trim()}`);
                    }

                    if (status === true || status === "present") {
                      presents++;
                    } else if (status === "justified") {
                      justified++;
                      presents++; // Justified counts towards present total
                    } else {
                      absents++;
                      absentDays.push(att.date.substring(5)); // MM-DD
                    }
                  });

                  const totalDays = presents + absents;
                  const pct = totalDays > 0 ? ((presents / totalDays) * 100).toFixed(1) : "0.0";

                  return (
                    <tr key={student.id} className="group hover:bg-slate-50 transition">
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-500 border-b border-slate-100">{student.matricula}</td>
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-b border-r border-slate-100 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] px-4 py-2.5 font-semibold text-slate-800 truncate max-w-[200px]" title={student.name}>{student.name}</td>
                      <td className="px-4 py-2.5 text-center font-bold bg-slate-50 border-x border-slate-100">
                        {totalDays === 0 ? (
                          <span className="text-slate-400 font-normal">—</span>
                        ) : (
                          <span className={`inline-block px-2 py-0.5 rounded font-bold ${
                            Number(pct) >= (group?.requiredAttendancePercentage ?? 80)
                              ? 'text-emerald-700 bg-emerald-50'
                              : 'text-rose-700 bg-rose-100 font-extrabold ring-1 ring-rose-300'
                          }`}>
                            {pct}%
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-center font-bold text-emerald-600 bg-slate-50 border-x border-slate-100">
                        {presents} {justified > 0 && <span className="text-amber-500 text-[10px] ml-1" title="Justificadas">({justified})</span>}
                      </td>
                      <td className="px-4 py-2.5 text-center font-bold text-rose-600 bg-slate-50 border-r border-slate-100">
                        {absents}
                      </td>
                      <td className="px-4 py-2.5 text-[10px] text-slate-500 bg-slate-50 border-r border-slate-100 break-words max-w-[140px]">
                        {absentDays.length > 0 ? absentDays.join(", ") : "-"}
                      </td>
                      <td className="px-4 py-2.5 text-[10px] text-slate-600 bg-slate-50 border-r border-slate-100 break-words max-w-[180px]">
                        {studentNotesList.length > 0 ? (
                          <div className="space-y-0.5">
                            {studentNotesList.map((sn, idx) => (
                              <span key={idx} className="block truncate text-indigo-700" title={sn}>
                                • {sn}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      {uniqueDates.map(d => {
                        const att = filteredAttendances.find(a => a.date === d);
                        const status = att?.records ? att.records[student.id] : undefined;
                        const isPresent = status === true || status === "present";
                        const isJustified = status === "justified";
                        const note = att?.notes ? att.notes[student.id] : undefined;
                        
                        return (
                          <td key={d} className="px-2 py-2.5 text-center relative group/cell">
                            {!att ? <span className="text-slate-300">-</span> : 
                             isPresent ? <Check className="w-3.5 h-3.5 text-emerald-500 mx-auto" /> : 
                             isJustified ? <Minus className="w-3.5 h-3.5 text-amber-500 mx-auto" /> :
                             <X className="w-3.5 h-3.5 text-rose-500 mx-auto" />}
                            {note && (
                              <span 
                                className="block text-[8px] text-indigo-600 font-medium truncate max-w-[45px] mx-auto mt-0.5"
                                title={`Nota (${d}): ${note}`}
                              >
                                📝 {note}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </SyncedScrollTable>
        </div>
      )}

      {/* TAB: ACTIVIDADES DETALLE */}
      {activeTab === "activities" && (
        <div className="animate-fade-in space-y-4">
          <div className="flex justify-between items-center bg-slate-50 p-3 rounded-lg border border-slate-100">
            <div className="text-sm text-slate-600 font-medium">Filtrar por Rubro</div>
            <select
              value={activitiesCategory}
              onChange={(e) => setActivitiesCategory(e.target.value)}
              className="text-sm border border-slate-200 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              {categories.length === 0 && <option value="">Sin categorías</option>}
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>{cat.name} ({cat.percentage}%)</option>
              ))}
            </select>
          </div>

          <SyncedScrollTable>
            <table className="w-full text-left text-xs text-slate-600 border-separate border-spacing-0 min-w-[700px]">
              <thead className="text-slate-500 font-semibold">
                <tr>
                  <th className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 px-4 py-3.5 w-24">Matrícula</th>
                  <th className="sticky top-0 left-0 z-30 bg-slate-50 border-b border-r border-slate-200 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] px-4 py-3.5 min-w-[165px]">Alumno</th>
                  {filteredActivities.length === 0 ? (
                    <th className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 px-4 py-3.5 font-normal text-slate-400 italic text-center">No hay actividades</th>
                  ) : (
                    filteredActivities.map(act => (
                      <th key={act.id} className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200 px-4 py-3.5 text-center min-w-[100px]">
                        <div className="font-semibold text-slate-800">{act.name}</div>
                        <div className="text-[9px] text-slate-400 mt-0.5">
                          {act.type === 'numeric' ? 'Calif (0-100)' : act.type === 'boolean' ? 'Entregado' : `Trabajos (/${act.totalWorks})`}
                        </div>
                      </th>
                    ))
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((student) => {
                  return (
                    <tr key={student.id} className="group hover:bg-slate-50 transition">
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-500 border-b border-slate-100">{student.matricula}</td>
                      <td className="sticky left-0 z-10 bg-white group-hover:bg-slate-50 border-b border-r border-slate-100 shadow-[2px_0_6px_-2px_rgba(15,23,42,0.08)] px-4 py-2.5 font-semibold text-slate-800 truncate max-w-[200px]" title={student.name}>{student.name}</td>
                      {filteredActivities.length === 0 ? (
                        <td className="px-4 py-2.5 text-center">-</td>
                      ) : (
                        filteredActivities.map(act => {
                          const g = grades.find(x => x.activityId === act.id && x.studentId === student.id);
                          return (
                            <td key={act.id} className="px-4 py-2.5 text-center">
                              {!g ? (
                                <span className="text-[10px] text-slate-400 italic">No entregado</span>
                              ) : act.type === 'numeric' ? (
                                <span className="font-bold text-slate-700">{g.grade}</span>
                              ) : act.type === 'boolean' ? (
                                g.delivered ? 
                                  <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-100">Sí</span> : 
                                  <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-600 border border-rose-100">No</span>
                              ) : (
                                <span className="font-bold text-slate-700">{g.deliveredWorks} <span className="text-slate-400 font-normal">/ {act.totalWorks}</span></span>
                              )}
                            </td>
                          );
                        })
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </SyncedScrollTable>
        </div>
      )}

    </div>
  );
}
