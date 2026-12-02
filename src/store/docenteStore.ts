/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { create } from "zustand";
import { Teacher, Group, Student, Category, Grade, Activity, Attendance, Team } from "../types";
import { getMexicoCityDateString } from "../lib/dateUtils";
import { db, auth, isLocalStorageFallback } from "../lib/firebase";
import {
  collection,
  doc,
  setDoc,
  getDoc,
  getDocs,
  query,
  where,
  deleteDoc,
  onSnapshot,
  writeBatch,
} from "firebase/firestore";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
} from "firebase/auth";

interface DocenteState {
  // Auth state
  currentTeacher: Teacher | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  authError: string | null;

  // Active navigation / view
  currentView: "landing" | "teacher-login" | "teacher-register" | "teacher-dashboard" | "student-portal" | "student-dashboard";
  activeGroupId: string | null;

  // Data collections
  groups: Group[];
  students: Student[];
  categories: Category[];
  grades: Grade[];
  activities: Activity[];
  attendances: Attendance[];
  teams: Team[];

  // Active student session (portal)
  activeStudent: Student | null;
  activeStudentGroup: Group | null;
  activeStudentCategories: Category[];
  activeStudentGrades: Grade[];
  activeStudentActivities: Activity[];
  activeStudentAttendances: Attendance[];

  // Database mode info
  isFirebaseMode: boolean;

  // Actions
  initialize: () => void;
  setView: (view: DocenteState["currentView"]) => void;
  setActiveGroup: (groupId: string | null) => void;
  clearAuthError: () => void;
  loadLocalData: (teacherId: string) => void;
  saveLocalData: () => void;
  subscribeToTeacherData: (teacherId: string) => void;
  subscribeToGroupsSubData: (groupIds: string[]) => void;

  // Teacher Auth Actions
  loginTeacher: (email: string, password: string) => Promise<boolean>;
  registerTeacher: (name: string, email: string, password: string) => Promise<boolean>;
  logoutTeacher: () => Promise<void>;

  // Group CRUD
  createGroup: (name: string, schoolYear: string) => Promise<void>;
  updateGroup: (groupId: string, name: string, schoolYear: string, requiredAttendancePercentage?: number) => Promise<void>;
  deleteGroup: (groupId: string) => Promise<void>;

  // Student CRUD & Import
  importStudents: (groupId: string, studentsToImport: { name: string; matricula: string }[]) => Promise<Student[]>;
  updateStudentOverride: (studentId: string, manualFinalGrade: number | null, manualStatus: "Aprobado" | "Reprobado" | "Sin Derecho" | "SD" | null) => Promise<void>;
  deleteStudent: (studentId: string) => Promise<void>;
  deleteAllStudents: (groupId: string) => Promise<void>;

  // Category CRUD
  createCategory: (groupId: string, name: string, percentage: number) => Promise<void>;
  updateCategory: (categoryId: string, name: string, percentage: number) => Promise<void>;
  deleteCategory: (categoryId: string) => Promise<void>;

  // Activity CRUD
  createActivity: (groupId: string, categoryId: string, name: string, type: "numeric"|"boolean"|"total", totalWorks: number, isTeamActivity: boolean, date: string) => Promise<void>;
  updateActivity: (activityId: string, categoryId: string, name: string, type: "numeric"|"boolean"|"total", totalWorks: number, isTeamActivity: boolean, date: string) => Promise<void>;
  deleteActivity: (activityId: string) => Promise<void>;
  deleteAllActivities: (groupId: string) => Promise<void>;

  // Team CRUD
  createTeam: (groupId: string, name: string, studentIds: string[]) => Promise<void>;
  updateTeam: (teamId: string, name: string, studentIds: string[]) => Promise<void>;
  deleteTeam: (teamId: string) => Promise<void>;

  // Attendance CRUD
  markAttendance: (
    groupId: string,
    date: string,
    records: Record<string, boolean | "present" | "absent" | "justified">,
    notes?: Record<string, string>,
    dayObservation?: string
  ) => Promise<void>;

  // Grade CRUD
  saveGrade: (studentId: string, categoryId: string, activityName: string, score: number, activityId?: string, delivered?: boolean, deliveredWorks?: number) => Promise<void>;
  deleteGrade: (gradeId: string) => Promise<void>;

  // Student Portal Actions
  accessStudentPortal: (matricula: string, accessCode: string) => Promise<{ success: boolean; error?: string }>;
  logoutStudent: () => void;
  subscribeToStudentData: (studentId: string, groupId: string) => void;
}

// Helper to generate access code
export function generateAccessCode(): string {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const numbers = "0123456789";
  let result = "";
  for (let i = 0; i < 2; i++) {
    result += letters.charAt(Math.floor(Math.random() * letters.length));
  }
  for (let i = 0; i < 2; i++) {
    result += numbers.charAt(Math.floor(Math.random() * numbers.length));
  }
  return result;
}

// Helper to generate uuid
export function generateUUID(): string {
  return "std_" + Math.random().toString(36).substr(2, 9) + "_" + Date.now().toString(36);
}

// Active Firestore listener unsubscribe references
let authUnsubscribe: (() => void) | null = null;
let groupsUnsubscribe: (() => void) | null = null;
let studentsUnsubscribe: (() => void) | null = null;
let categoriesUnsubscribe: (() => void) | null = null;
let gradesUnsubscribe: (() => void) | null = null;
let activitiesUnsubscribe: (() => void) | null = null;
let attendancesUnsubscribe: (() => void) | null = null;
let teamsUnsubscribe: (() => void) | null = null;
let studentPortalUnsubscribers: (() => void)[] = [];
let lastSubscribedGroupIds: string[] = [];
let activeSubscribedTeacherId: string | null = null;
let activeSubscribedStudentId: string | null = null;

const arraysAreEqual = (a: string[], b: string[]): boolean => {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((val, index) => val === sortedB[index]);
};

const clearTeacherSubscriptions = () => {
  if (groupsUnsubscribe) {
    groupsUnsubscribe();
    groupsUnsubscribe = null;
  }
  if (studentsUnsubscribe) {
    studentsUnsubscribe();
    studentsUnsubscribe = null;
  }
  if (categoriesUnsubscribe) {
    categoriesUnsubscribe();
    categoriesUnsubscribe = null;
  }
  if (gradesUnsubscribe) {
    gradesUnsubscribe();
    gradesUnsubscribe = null;
  }
  if (activitiesUnsubscribe) {
    activitiesUnsubscribe();
    activitiesUnsubscribe = null;
  }
  if (attendancesUnsubscribe) {
    attendancesUnsubscribe();
    attendancesUnsubscribe = null;
  }
  if (teamsUnsubscribe) {
    teamsUnsubscribe();
    teamsUnsubscribe = null;
  }
  activeSubscribedTeacherId = null;
};

const clearStudentPortalSubscriptions = () => {
  studentPortalUnsubscribers.forEach((unsub) => unsub());
  studentPortalUnsubscribers = [];
  activeSubscribedStudentId = null;
};

export const useDocenteStore = create<DocenteState>((set, get) => ({
  currentTeacher: null,
  isAuthenticated: false,
  authLoading: true,
  authError: null,

  currentView: "landing",
  activeGroupId: null,

  groups: [],
  students: [],
  categories: [],
  grades: [],
  activities: [],
  attendances: [],
  teams: [],

  activeStudent: null,
  activeStudentGroup: null,
  activeStudentCategories: [],
  activeStudentGrades: [],
  activeStudentActivities: [],
  activeStudentAttendances: [],

  isFirebaseMode: !isLocalStorageFallback,

  initialize: () => {
    // Listen to Firebase Auth state if configured
    if (!isLocalStorageFallback && auth) {
      if (authUnsubscribe) {
        authUnsubscribe();
      }
      const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
        if (firebaseUser) {
          try {
            // Fetch teacher name from Firestore or default to email name
            let teacherName = firebaseUser.displayName || "Profesor";
            try {
              const teacherDoc = await getDoc(doc(db, "teachers", firebaseUser.uid));
              if (teacherDoc.exists()) {
                teacherName = teacherDoc.data().name;
              }
            } catch (permErr) {
              console.warn("Could not fetch teacher profile (permissions or missing), using fallback:", permErr);
            }

            const teacher: Teacher = {
              uid: firebaseUser.uid,
              name: teacherName,
              email: firebaseUser.email || "",
            };

            set({
              currentTeacher: teacher,
              isAuthenticated: true,
              authLoading: false,
              currentView: get().currentView === "landing" || get().currentView === "teacher-login" || get().currentView === "teacher-register"
                ? "teacher-dashboard"
                : get().currentView,
            });

            // Fetch live data for teacher
            get().subscribeToTeacherData(firebaseUser.uid);
          } catch (err) {
            console.error("Error setting up teacher info:", err);
            set({ authLoading: false });
          }
        } else {
          set({
            currentTeacher: null,
            isAuthenticated: false,
            authLoading: false,
            groups: [],
            students: [],
            categories: [],
            grades: [],
          });
        }
      });
      authUnsubscribe = unsub;
    } else {
      // Local storage fallback initialization
      const localTeacher = localStorage.getItem("docente_current_teacher");
      if (localTeacher) {
        const teacher = JSON.parse(localTeacher);
        set({
          currentTeacher: teacher,
          isAuthenticated: true,
          authLoading: false,
          currentView: get().currentView === "landing" || get().currentView === "teacher-login"
            ? "teacher-dashboard"
            : get().currentView,
        });
        get().loadLocalData(teacher.uid);
      } else {
        set({ authLoading: false });
      }
    }
  },

  setView: (view) => set({ currentView: view }),

  setActiveGroup: (groupId) => set({ activeGroupId: groupId }),

  clearAuthError: () => set({ authError: null }),

  // Load from local storage for offline fallback
  loadLocalData: (teacherId: string) => {
    const localGroups = localStorage.getItem(`docente_groups_${teacherId}`) || "[]";
    const localStudents = localStorage.getItem(`docente_students_${teacherId}`) || "[]";
    const localCategories = localStorage.getItem(`docente_categories_${teacherId}`) || "[]";
    const localGrades = localStorage.getItem(`docente_grades_${teacherId}`) || "[]";
    const localActivities = localStorage.getItem(`docente_activities_${teacherId}`) || "[]";
    const localAttendances = localStorage.getItem(`docente_attendances_${teacherId}`) || "[]";
    const localTeams = localStorage.getItem(`docente_teams_${teacherId}`) || "[]";

    set({
      groups: JSON.parse(localGroups),
      students: JSON.parse(localStudents),
      categories: JSON.parse(localCategories),
      grades: JSON.parse(localGrades),
      activities: JSON.parse(localActivities),
      attendances: JSON.parse(localAttendances),
      teams: JSON.parse(localTeams),
    });
  },

  saveLocalData: () => {
    const teacher = get().currentTeacher;
    if (!teacher) return;
    const { groups, students, categories, grades, activities, attendances, teams } = get();
    localStorage.setItem(`docente_groups_${teacher.uid}`, JSON.stringify(groups));
    localStorage.setItem(`docente_students_${teacher.uid}`, JSON.stringify(students));
    localStorage.setItem(`docente_categories_${teacher.uid}`, JSON.stringify(categories));
    localStorage.setItem(`docente_grades_${teacher.uid}`, JSON.stringify(grades));
    localStorage.setItem(`docente_activities_${teacher.uid}`, JSON.stringify(activities));
    localStorage.setItem(`docente_attendances_${teacher.uid}`, JSON.stringify(attendances));
    localStorage.setItem(`docente_teams_${teacher.uid}`, JSON.stringify(teams));
  },

  // Real-time Firestore subscriptions for Teacher
  subscribeToTeacherData: (teacherId: string) => {
    if (isLocalStorageFallback || !db) return;

    if (activeSubscribedTeacherId === teacherId && groupsUnsubscribe) {
      return;
    }

    // Clear existing subs
    clearTeacherSubscriptions();
    lastSubscribedGroupIds = [];
    activeSubscribedTeacherId = teacherId;

    try {
      // 1. Subscribe to Groups
      const groupsQuery = query(collection(db, "groups"), where("teacherId", "==", teacherId));
      groupsUnsubscribe = onSnapshot(groupsQuery, (snapshot) => {
        const groupsList: Group[] = [];
        snapshot.forEach((d) => {
          groupsList.push({ id: d.id, ...d.data() } as Group);
        });
        set({ groups: groupsList.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || "")) });

        // Subscribe to items belonging to these groups
        const groupIds = groupsList.map((g) => g.id);
        if (groupIds.length > 0) {
          get().subscribeToGroupsSubData(groupIds);
        } else {
          set({ students: [], categories: [], grades: [], activities: [], attendances: [], teams: [] });
          if (studentsUnsubscribe) { studentsUnsubscribe(); studentsUnsubscribe = null; }
          if (categoriesUnsubscribe) { categoriesUnsubscribe(); categoriesUnsubscribe = null; }
          if (gradesUnsubscribe) { gradesUnsubscribe(); gradesUnsubscribe = null; }
          if (activitiesUnsubscribe) { activitiesUnsubscribe(); activitiesUnsubscribe = null; }
          if (attendancesUnsubscribe) { attendancesUnsubscribe(); attendancesUnsubscribe = null; }
          if (teamsUnsubscribe) { teamsUnsubscribe(); teamsUnsubscribe = null; }
          lastSubscribedGroupIds = [];
        }
      }, (error) => {
        console.error("Error subscribing to groups:", error);
      });
    } catch (err) {
      console.error("Failed to setup subscriptions:", err);
    }
  },

  subscribeToGroupsSubData: (groupIds: string[]) => {
    if (isLocalStorageFallback || !db) return;

    // Avoid redundant calls and infinite loop updates
    if (arraysAreEqual(lastSubscribedGroupIds, groupIds)) {
      return;
    }

    // Clean up previous sub-data listeners first
    if (studentsUnsubscribe) {
      studentsUnsubscribe();
      studentsUnsubscribe = null;
    }
    if (categoriesUnsubscribe) {
      categoriesUnsubscribe();
      categoriesUnsubscribe = null;
    }
    if (gradesUnsubscribe) {
      gradesUnsubscribe();
      gradesUnsubscribe = null;
    }
    if (activitiesUnsubscribe) {
      activitiesUnsubscribe();
      activitiesUnsubscribe = null;
    }
    if (attendancesUnsubscribe) {
      attendancesUnsubscribe();
      attendancesUnsubscribe = null;
    }
    if (teamsUnsubscribe) {
      teamsUnsubscribe();
      teamsUnsubscribe = null;
    }

    lastSubscribedGroupIds = [...groupIds];

    try {
      // We do real-time onSnapshot for students, categories, grades, activities, attendances, teams
      // 2. Subscribe to Students
      const studentsQuery = query(collection(db, "students"), where("groupId", "in", groupIds));
      studentsUnsubscribe = onSnapshot(studentsQuery, (snapshot) => {
        const studentsList: Student[] = [];
        snapshot.forEach((d) => {
          studentsList.push({ id: d.id, ...d.data() } as Student);
        });
        set({ students: studentsList });
      }, (error) => {
        console.error("Error subscribing to students:", error);
      });

      // 3. Subscribe to Categories
      const categoriesQuery = query(collection(db, "categories"), where("groupId", "in", groupIds));
      categoriesUnsubscribe = onSnapshot(categoriesQuery, (snapshot) => {
        const categoriesList: Category[] = [];
        snapshot.forEach((d) => {
          categoriesList.push({ id: d.id, ...d.data() } as Category);
        });
        set({ categories: categoriesList });
      }, (error) => {
        console.error("Error subscribing to categories:", error);
      });

      // 4. Subscribe to Grades
      // Let's query all grades.
      gradesUnsubscribe = onSnapshot(collection(db, "grades"), (snapshot) => {
        const gradesList: Grade[] = [];
        snapshot.forEach((d) => {
          gradesList.push({ id: d.id, ...d.data() } as Grade);
        });
        set({ grades: gradesList });
      }, (error) => {
        console.error("Error subscribing to grades:", error);
      });

      // 5. Subscribe to Activities
      const activitiesQuery = query(collection(db, "activities"), where("groupId", "in", groupIds));
      activitiesUnsubscribe = onSnapshot(activitiesQuery, (snapshot) => {
        const activitiesList: Activity[] = [];
        snapshot.forEach((d) => {
          activitiesList.push({ id: d.id, ...d.data() } as Activity);
        });
        set({ activities: activitiesList });
      }, (error) => {
        console.error("Error subscribing to activities:", error);
      });

      // 6. Subscribe to Attendances
      const attendancesQuery = query(collection(db, "attendances"), where("groupId", "in", groupIds));
      attendancesUnsubscribe = onSnapshot(attendancesQuery, (snapshot) => {
        const attendancesList: Attendance[] = [];
        snapshot.forEach((d) => {
          attendancesList.push({ id: d.id, ...d.data() } as Attendance);
        });
        set({ attendances: attendancesList });
      }, (error) => {
        console.error("Error subscribing to attendances:", error);
      });

      // 7. Subscribe to Teams
      const teamsQuery = query(collection(db, "teams"), where("groupId", "in", groupIds));
      teamsUnsubscribe = onSnapshot(teamsQuery, (snapshot) => {
        const teamsList: Team[] = [];
        snapshot.forEach((d) => {
          teamsList.push({ id: d.id, ...d.data() } as Team);
        });
        set({ teams: teamsList });
      }, (error) => {
        console.error("Error subscribing to teams:", error);
      });
    } catch (e) {
      console.error("Error subscribing to group subdata:", e);
    }
  },

  // TEACHER AUTH ACTIONS
  loginTeacher: async (email, password) => {
    set({ authLoading: true, authError: null });

    if (!isLocalStorageFallback && auth) {
      try {
        await signInWithEmailAndPassword(auth, email, password);
        return true;
      } catch (err: any) {
        let errMsg = "Error al iniciar sesión. Verifique sus datos.";
        if (err.code === "auth/invalid-credential" || err.code === "auth/wrong-password" || err.code === "auth/user-not-found") {
          errMsg = "Correo o contraseña incorrectos.";
        } else if (err.code === "auth/invalid-email") {
          errMsg = "Formato de correo inválido.";
        }
        set({ authError: errMsg, authLoading: false });
        return false;
      }
    } else {
      // Offline fallback: Check local accounts
      const localAccounts = localStorage.getItem("docente_local_teachers") || "[]";
      const accounts: Teacher[] = JSON.parse(localAccounts);
      // Also check credentials (stored in localStorage with prefix)
      const foundTeacher = accounts.find((a) => a.email.toLowerCase() === email.toLowerCase());
      const savedPass = localStorage.getItem(`docente_pass_${email.toLowerCase()}`);

      if (foundTeacher && savedPass === password) {
        set({
          currentTeacher: foundTeacher,
          isAuthenticated: true,
          authLoading: false,
          authError: null,
          currentView: "teacher-dashboard",
        });
        localStorage.setItem("docente_current_teacher", JSON.stringify(foundTeacher));
        get().loadLocalData(foundTeacher.uid);
        return true;
      } else if (email.toLowerCase() === "profe@sistema.com" && password === "123456") {
        // Pre-loaded convenient account
        const preloadedTeacher: Teacher = {
          uid: "teacher_profe_demo",
          name: "Profesor Demo",
          email: "profe@sistema.com",
        };
        accounts.push(preloadedTeacher);
        localStorage.setItem("docente_local_teachers", JSON.stringify(accounts));
        localStorage.setItem(`docente_pass_profe@sistema.com`, "123456");

        set({
          currentTeacher: preloadedTeacher,
          isAuthenticated: true,
          authLoading: false,
          authError: null,
          currentView: "teacher-dashboard",
        });
        localStorage.setItem("docente_current_teacher", JSON.stringify(preloadedTeacher));
        get().loadLocalData(preloadedTeacher.uid);
        return true;
      } else {
        set({ authError: "Correo o contraseña incorrectos.", authLoading: false });
        return false;
      }
    }
  },

  registerTeacher: async (name, email, password) => {
    set({ authLoading: true, authError: null });

    if (!isLocalStorageFallback && auth && db) {
      try {
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        const uid = userCredential.user.uid;

        // Save teacher profile in Firestore
        await setDoc(doc(db, "teachers", uid), {
          uid,
          name,
          email,
        });

        return true;
      } catch (err: any) {
        let errMsg = "Error al registrarse. Intente de nuevo.";
        if (err.code === "auth/email-already-in-use") {
          errMsg = "Este correo electrónico ya está registrado.";
        } else if (err.code === "auth/weak-password") {
          errMsg = "La contraseña debe tener al menos 6 caracteres.";
        } else if (err.code === "auth/invalid-email") {
          errMsg = "Formato de correo inválido.";
        }
        set({ authError: errMsg, authLoading: false });
        return false;
      }
    } else {
      // Local storage fallback
      const localAccounts = localStorage.getItem("docente_local_teachers") || "[]";
      const accounts: Teacher[] = JSON.parse(localAccounts);

      if (accounts.some((a) => a.email.toLowerCase() === email.toLowerCase()) || email.toLowerCase() === "profe@sistema.com") {
        set({ authError: "Este correo electrónico ya está registrado.", authLoading: false });
        return false;
      }

      const newTeacher: Teacher = {
        uid: "teacher_" + Math.random().toString(36).substr(2, 9),
        name,
        email,
      };

      accounts.push(newTeacher);
      localStorage.setItem("docente_local_teachers", JSON.stringify(accounts));
      localStorage.setItem(`docente_pass_${email.toLowerCase()}`, password);

      set({
        currentTeacher: newTeacher,
        isAuthenticated: true,
        authLoading: false,
        authError: null,
        currentView: "teacher-dashboard",
      });
      localStorage.setItem("docente_current_teacher", JSON.stringify(newTeacher));
      get().loadLocalData(newTeacher.uid);
      return true;
    }
  },

  logoutTeacher: async () => {
    // Unsubscribe all
    clearTeacherSubscriptions();
    lastSubscribedGroupIds = [];

    if (!isLocalStorageFallback && auth) {
      await firebaseSignOut(auth);
    } else {
      localStorage.removeItem("docente_current_teacher");
    }

    set({
      currentTeacher: null,
      isAuthenticated: false,
      groups: [],
      students: [],
      categories: [],
      grades: [],
      activities: [],
      attendances: [],
      teams: [],
      activeGroupId: null,
      currentView: "landing",
    });
  },

  // GROUP CRUD
  createGroup: async (name, schoolYear) => {
    const teacher = get().currentTeacher;
    if (!teacher) return;

    const id = generateUUID();
    const newGroup: Group = {
      id,
      teacherId: teacher.uid,
      name,
      schoolYear,
      requiredAttendancePercentage: 80,
      createdAt: new Date().toISOString(),
    };

    set((state) => ({
      groups: [newGroup, ...state.groups]
    }));

    if (!isLocalStorageFallback && db) {
      try {
        await setDoc(doc(db, "groups", id), newGroup);
      } catch (e) {
        console.error("Error creating group in Firestore:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  updateGroup: async (groupId, name, schoolYear, requiredAttendancePercentage) => {
    set((state) => ({
      groups: state.groups.map((g) => {
        if (g.id === groupId) {
          const up: Group = { ...g, name, schoolYear };
          if (requiredAttendancePercentage !== undefined) {
            up.requiredAttendancePercentage = requiredAttendancePercentage;
          }
          return up;
        }
        return g;
      })
    }));

    if (!isLocalStorageFallback && db) {
      try {
        const updateData: any = { name, schoolYear };
        if (requiredAttendancePercentage !== undefined) {
          updateData.requiredAttendancePercentage = requiredAttendancePercentage;
        }
        await setDoc(doc(db, "groups", groupId), updateData, { merge: true });
      } catch (e) {
        console.error("Error updating group in Firestore:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  deleteGroup: async (groupId) => {
    set((state) => {
      const studentIds = new Set(state.students.filter((s) => s.groupId === groupId).map((s) => s.id));
      return {
        groups: state.groups.filter((g) => g.id !== groupId),
        students: state.students.filter((s) => s.groupId !== groupId),
        categories: state.categories.filter((c) => c.groupId !== groupId),
        grades: state.grades.filter((g) => !studentIds.has(g.studentId)),
        activities: state.activities.filter((a) => a.groupId !== groupId),
        attendances: state.attendances.filter((a) => a.groupId !== groupId),
        teams: state.teams.filter((t) => t.groupId !== groupId),
        activeGroupId: state.activeGroupId === groupId ? null : state.activeGroupId,
      };
    });

    if (!isLocalStorageFallback && db) {
      try {
        // 1. Query students in the group
        const studentsQuery = query(collection(db, "students"), where("groupId", "==", groupId));
        const studentsSnap = await getDocs(studentsQuery);
        
        const batch = writeBatch(db);
        
        // 2. Query grades for each student in the group and delete them
        for (const studentDoc of studentsSnap.docs) {
          const gradesQuery = query(collection(db, "grades"), where("studentId", "==", studentDoc.id));
          const gradesSnap = await getDocs(gradesQuery);
          gradesSnap.forEach((gradeDoc) => {
            batch.delete(gradeDoc.ref);
          });
          // Delete student
          batch.delete(studentDoc.ref);
        }

        // 3. Query and delete categories
        const categoriesQuery = query(collection(db, "categories"), where("groupId", "==", groupId));
        const categoriesSnap = await getDocs(categoriesQuery);
        categoriesSnap.forEach((catDoc) => {
          batch.delete(catDoc.ref);
        });

        // 4. Query and delete activities
        const activitiesQuery = query(collection(db, "activities"), where("groupId", "==", groupId));
        const activitiesSnap = await getDocs(activitiesQuery);
        activitiesSnap.forEach((actDoc) => {
          batch.delete(actDoc.ref);
        });

        // 5. Query and delete attendances
        const attendancesQuery = query(collection(db, "attendances"), where("groupId", "==", groupId));
        const attendancesSnap = await getDocs(attendancesQuery);
        attendancesSnap.forEach((attDoc) => {
          batch.delete(attDoc.ref);
        });

        // 6. Query and delete teams
        const teamsQuery = query(collection(db, "teams"), where("groupId", "==", groupId));
        const teamsSnap = await getDocs(teamsQuery);
        teamsSnap.forEach((tDoc) => {
          batch.delete(tDoc.ref);
        });

        // 7. Delete the group document
        batch.delete(doc(db, "groups", groupId));

        // Commit batch
        await batch.commit();
      } catch (e) {
        console.error("Error deleting group from Firestore:", e);
      }
    } else {
      setTimeout(() => {
        get().saveLocalData();
      }, 0);
    }
  },

  // STUDENT CRUD & IMPORT
  importStudents: async (groupId, studentsToImport) => {
    const importedList: Student[] = studentsToImport.map((stu) => ({
      id: generateUUID(),
      groupId,
      name: stu.name,
      matricula: stu.matricula.trim(),
      accessCode: generateAccessCode(),
      active: true,
      createdAt: new Date().toISOString(),
    }));

    if (!isLocalStorageFallback && db) {
      try {
        const batch = writeBatch(db);
        importedList.forEach((student) => {
          batch.set(doc(db, "students", student.id), student);
        });
        await batch.commit();
      } catch (e) {
        console.error("Error importing students in Firestore batch:", e);
      }
    } else {
      set((state) => {
        const updated = [...state.students, ...importedList];
        setTimeout(() => get().saveLocalData(), 0);
        return { students: updated };
      });
    }

    return importedList;
  },

  updateStudentOverride: async (studentId, manualFinalGrade, manualStatus) => {
    const safeGrade =
      manualFinalGrade === undefined || manualFinalGrade === null || Number.isNaN(manualFinalGrade)
        ? null
        : manualFinalGrade;
    const safeStatus = manualStatus === undefined ? null : manualStatus;

    // Optimistically update local state immediately (both Firebase & LocalStorage modes)
    set((state) => ({
      students: state.students.map((s) =>
        s.id === studentId ? { ...s, manualFinalGrade: safeGrade, manualStatus: safeStatus } : s
      ),
    }));

    if (!isLocalStorageFallback && db) {
      try {
        await setDoc(
          doc(db, "students", studentId),
          { manualFinalGrade: safeGrade, manualStatus: safeStatus },
          { merge: true }
        );
      } catch (e) {
        console.error("Error updating student override in Firestore:", e);
        throw e;
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  deleteStudent: async (studentId) => {
    set((state) => ({
      students: state.students.filter((s) => s.id !== studentId),
      grades: state.grades.filter((g) => g.studentId !== studentId),
    }));

    if (!isLocalStorageFallback && db) {
      try {
        await deleteDoc(doc(db, "students", studentId));
        // Also delete student's grades
        const q = query(collection(db, "grades"), where("studentId", "==", studentId));
        const snapshot = await getDocs(q);
        const batch = writeBatch(db);
        snapshot.forEach((d) => {
          batch.delete(doc(db, "grades", d.id));
        });
        await batch.commit();
      } catch (e) {
        console.error("Error deleting student:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  deleteAllStudents: async (groupId) => {
    set((state) => {
      const studentIdsToRemove = new Set(state.students.filter(s => s.groupId === groupId).map(s => s.id));
      return {
        students: state.students.filter((s) => s.groupId !== groupId),
        grades: state.grades.filter((g) => !studentIdsToRemove.has(g.studentId)),
      };
    });

    if (!isLocalStorageFallback && db) {
      try {
        const qStudents = query(collection(db, "students"), where("groupId", "==", groupId));
        const snapStudents = await getDocs(qStudents);
        const batch = writeBatch(db);
        const studentIds: string[] = [];
        
        snapStudents.forEach((d) => {
          studentIds.push(d.id);
          batch.delete(doc(db, "students", d.id));
        });
        
        // Also delete grades
        if (studentIds.length > 0) {
          // split into chunks if > 10
          for (let i = 0; i < studentIds.length; i += 10) {
            const chunk = studentIds.slice(i, i + 10);
            const qGrades = query(collection(db, "grades"), where("studentId", "in", chunk));
            const snapGrades = await getDocs(qGrades);
            snapGrades.forEach(g => batch.delete(doc(db, "grades", g.id)));
          }
        }
        
        await batch.commit();
      } catch (e) {
        console.error("Error deleting all students:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  // CATEGORY CRUD
  createCategory: async (groupId, name, percentage) => {
    const id = generateUUID();
    const newCat: Category = {
      id,
      groupId,
      name,
      percentage,
    };

    set((state) => ({
      categories: [...state.categories, newCat]
    }));

    if (!isLocalStorageFallback && db) {
      try {
        await setDoc(doc(db, "categories", id), newCat);
      } catch (e) {
        console.error("Error creating category:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  updateCategory: async (categoryId, name, percentage) => {
    set((state) => ({
      categories: state.categories.map((c) =>
        c.id === categoryId ? { ...c, name, percentage } : c
      )
    }));

    if (!isLocalStorageFallback && db) {
      try {
        await setDoc(doc(db, "categories", categoryId), { name, percentage }, { merge: true });
      } catch (e) {
        console.error("Error updating category:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  deleteCategory: async (categoryId) => {
    set((state) => {
      const actIdsToRemove = new Set(state.activities.filter(a => a.categoryId === categoryId).map(a => a.id));
      return {
        categories: state.categories.filter((c) => c.id !== categoryId),
        activities: state.activities.filter((a) => a.categoryId !== categoryId),
        grades: state.grades.filter((g) => g.categoryId !== categoryId && (!g.activityId || !actIdsToRemove.has(g.activityId))),
      };
    });

    if (!isLocalStorageFallback && db) {
      try {
        await deleteDoc(doc(db, "categories", categoryId));

        // Delete activities belonging to this category
        const qAct = query(collection(db, "activities"), where("categoryId", "==", categoryId));
        const snapAct = await getDocs(qAct);
        const batch = writeBatch(db);
        const actIds: string[] = [];
        snapAct.forEach((d) => {
          actIds.push(d.id);
          batch.delete(doc(db, "activities", d.id));
        });

        // Clean up grades for this category
        const q = query(collection(db, "grades"), where("categoryId", "==", categoryId));
        const snapshot = await getDocs(q);
        snapshot.forEach((d) => {
          batch.delete(doc(db, "grades", d.id));
        });

        // Clean up any grades with matching activityIds
        for (const aId of actIds) {
          const qGrades = query(collection(db, "grades"), where("activityId", "==", aId));
          const snapGrades = await getDocs(qGrades);
          snapGrades.forEach(d => batch.delete(doc(db, "grades", d.id)));
        }

        await batch.commit();
      } catch (e) {
        console.error("Error deleting category:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  // GRADE CRUD
  saveGrade: async (studentId, categoryId, activityName, score, activityId, delivered, deliveredWorks) => {
    // Generate an ID based on student, category and activityName (or activityId) to make it unique or overwrite
    const existingGrade = get().grades.find(
      (g) => g.studentId === studentId && (
        (activityId && g.activityId === activityId) || 
        (!activityId && g.categoryId === categoryId && (g.activityName || "").trim().toLowerCase() === activityName.trim().toLowerCase())
      )
    );

    const gradeId = existingGrade ? existingGrade.id : generateUUID();
    const gradeObj: Grade = {
      id: gradeId,
      studentId,
      categoryId,
      activityName: activityName.trim(),
      grade: score,
      ...(activityId !== undefined ? { activityId } : {}),
      ...(delivered !== undefined ? { delivered } : {}),
      ...(deliveredWorks !== undefined ? { deliveredWorks } : {}),
      date: getMexicoCityDateString(),
    };

    set((state) => {
      let updated;
      if (existingGrade) {
        updated = state.grades.map((g) => (g.id === gradeId ? gradeObj : g));
      } else {
        updated = [...state.grades, gradeObj];
      }
      return { grades: updated };
    });

    if (!isLocalStorageFallback && db) {
      try {
        await setDoc(doc(db, "grades", gradeId), gradeObj);
      } catch (e) {
        console.error("Error saving grade:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  deleteGrade: async (gradeId) => {
    set((state) => {
      const updated = state.grades.filter((g) => g.id !== gradeId);
      return { grades: updated };
    });
    if (!isLocalStorageFallback && db) {
      try {
        await deleteDoc(doc(db, "grades", gradeId));
      } catch (e) {
        console.error("Error deleting grade:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  // ACTIVITY CRUD
  createActivity: async (groupId, categoryId, name, type, totalWorks, isTeamActivity, date) => {
    const newActivity: Activity = {
      id: generateUUID(),
      groupId,
      categoryId,
      name,
      type,
      totalWorks,
      isTeamActivity,
      date,
    };
    set((state) => ({ activities: [...state.activities, newActivity] }));
    if (!isLocalStorageFallback && db) {
      try {
        await setDoc(doc(db, "activities", newActivity.id), newActivity);
      } catch (e) {
        console.error("Error creating activity:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },
  updateActivity: async (activityId, categoryId, name, type, totalWorks, isTeamActivity, date) => {
    set((state) => ({
      activities: state.activities.map((a) =>
        a.id === activityId ? { ...a, categoryId, name, type, totalWorks, isTeamActivity, date } : a
      ),
      grades: state.grades.map((g) =>
        g.activityId === activityId ? { ...g, categoryId, activityName: name } : g
      ),
    }));
    if (!isLocalStorageFallback && db) {
      try {
        await setDoc(doc(db, "activities", activityId), { categoryId, name, type, totalWorks, isTeamActivity, date }, { merge: true });
        
        // Sync categoryId and name to all grades belonging to this activity
        const qGrades = query(collection(db, "grades"), where("activityId", "==", activityId));
        const snapGrades = await getDocs(qGrades);
        if (!snapGrades.empty) {
          const batch = writeBatch(db);
          snapGrades.forEach((d) => {
            batch.update(doc(db, "grades", d.id), { categoryId, activityName: name });
          });
          await batch.commit();
        }
      } catch (e) {
        console.error("Error updating activity:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },
  deleteActivity: async (activityId) => {
    set((state) => ({ 
      activities: state.activities.filter((a) => a.id !== activityId),
      grades: state.grades.filter((g) => g.activityId !== activityId)
    }));
    if (!isLocalStorageFallback && db) {
      try {
        await deleteDoc(doc(db, "activities", activityId));
        // Delete all related grades in Firestore
        const qGrades = query(collection(db, "grades"), where("activityId", "==", activityId));
        const snapGrades = await getDocs(qGrades);
        if (!snapGrades.empty) {
          const batch = writeBatch(db);
          snapGrades.forEach((d) => {
            batch.delete(doc(db, "grades", d.id));
          });
          await batch.commit();
        }
      } catch (e) {
        console.error("Error deleting activity:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  deleteAllActivities: async (groupId) => {
    if (!isLocalStorageFallback && db) {
      try {
        const qAct = query(collection(db, "activities"), where("groupId", "==", groupId));
        const snapAct = await getDocs(qAct);
        const batch = writeBatch(db);
        const activityIds: string[] = [];
        
        snapAct.forEach((d) => {
          activityIds.push(d.id);
          batch.delete(doc(db, "activities", d.id));
        });
        
        // delete related grades
        if (activityIds.length > 0) {
          for (let i = 0; i < activityIds.length; i += 10) {
            const chunk = activityIds.slice(i, i + 10);
            const qGrades = query(collection(db, "grades"), where("activityId", "in", chunk));
            const snapGrades = await getDocs(qGrades);
            snapGrades.forEach(g => batch.delete(doc(db, "grades", g.id)));
          }
        }
        await batch.commit();
      } catch (e) {
        console.error("Error deleting all activities:", e);
      }
    } else {
      set((state) => {
        const actIdsToRemove = new Set(state.activities.filter(a => a.groupId === groupId).map(a => a.id));
        const updatedActs = state.activities.filter((a) => a.groupId !== groupId);
        const updatedGrades = state.grades.filter((g) => !g.activityId || !actIdsToRemove.has(g.activityId));
        setTimeout(() => get().saveLocalData(), 0);
        return { 
          activities: updatedActs,
          grades: updatedGrades
        };
      });
    }
  },

  // TEAM CRUD
  createTeam: async (groupId, name, studentIds) => {
    const newTeam: Team = { id: generateUUID(), groupId, name, studentIds };
    if (!isLocalStorageFallback && db) {
      await setDoc(doc(db, "teams", newTeam.id), newTeam);
    } else {
      set((state) => ({ teams: [...state.teams, newTeam] }));
      setTimeout(() => get().saveLocalData(), 0);
    }
  },
  updateTeam: async (teamId, name, studentIds) => {
    if (!isLocalStorageFallback && db) {
      await setDoc(doc(db, "teams", teamId), { name, studentIds }, { merge: true });
    } else {
      set((state) => ({
        teams: state.teams.map((t) => (t.id === teamId ? { ...t, name, studentIds } : t)),
      }));
      setTimeout(() => get().saveLocalData(), 0);
    }
  },
  deleteTeam: async (teamId) => {
    if (!isLocalStorageFallback && db) {
      await deleteDoc(doc(db, "teams", teamId));
    } else {
      set((state) => ({ teams: state.teams.filter((t) => t.id !== teamId) }));
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  // ATTENDANCE CRUD
  markAttendance: async (groupId, date, records, notes, dayObservation) => {
    const existing = get().attendances.find((a) => a.groupId === groupId && a.date === date);
    const attendanceId = existing ? existing.id : generateUUID();
    const attendanceObj: Attendance = {
      id: attendanceId,
      groupId,
      date,
      records,
      notes: notes !== undefined ? notes : (existing?.notes || {}),
      dayObservation: dayObservation !== undefined ? dayObservation : (existing?.dayObservation || "")
    };

    set((state) => {
      const exists = state.attendances.some((a) => a.id === attendanceId || (a.groupId === groupId && a.date === date));
      const updated = exists
        ? state.attendances.map((a) => (a.id === attendanceId || (a.groupId === groupId && a.date === date)) ? attendanceObj : a)
        : [...state.attendances, attendanceObj];
      return { attendances: updated };
    });

    if (!isLocalStorageFallback && db) {
      try {
        await setDoc(doc(db, "attendances", attendanceId), attendanceObj);
      } catch (e) {
        console.error("Error saving attendance to Firestore:", e);
      }
    } else {
      setTimeout(() => get().saveLocalData(), 0);
    }
  },

  // STUDENT PORTAL ACTIONS
  accessStudentPortal: async (matricula, accessCode) => {
    const trimmedMatricula = matricula.trim();
    const trimmedCode = accessCode.trim().toUpperCase().replace(/\s+/g, "");

    if (!trimmedMatricula || !trimmedCode) {
      return { success: false, error: "Por favor ingresa tanto tu matrícula como tu código de acceso." };
    }

    if (!isLocalStorageFallback && db) {
      try {
        // Query student where matricula == trimmedMatricula (trying exact, uppercase, and lowercase for tolerance)
        const studentsRef = collection(db, "students");
        let querySnapshot = await getDocs(query(studentsRef, where("matricula", "==", trimmedMatricula)));

        if (querySnapshot.empty && trimmedMatricula.toUpperCase() !== trimmedMatricula) {
          querySnapshot = await getDocs(query(studentsRef, where("matricula", "==", trimmedMatricula.toUpperCase())));
        }
        if (querySnapshot.empty && trimmedMatricula.toLowerCase() !== trimmedMatricula) {
          querySnapshot = await getDocs(query(studentsRef, where("matricula", "==", trimmedMatricula.toLowerCase())));
        }

        if (querySnapshot.empty) {
          return { success: false, error: "Matrícula no encontrada. Verifica que esté escrita correctamente." };
        }

        let matchedStudent: Student | null = null;
        querySnapshot.forEach((doc) => {
          const data = doc.data() as Student;
          const stuCode = (data.accessCode || "").trim().toUpperCase().replace(/\s+/g, "");
          if (stuCode === trimmedCode) {
            matchedStudent = { id: doc.id, ...data };
          }
        });

        if (!matchedStudent) {
          return { success: false, error: "Código de acceso incorrecto. Verifica mayúsculas y números con tu profesor." };
        }

        // Student matches! Load group info
        const student: Student = matchedStudent;
        const groupDoc = await getDoc(doc(db, "groups", student.groupId));
        const group = groupDoc.exists() ? ({ id: groupDoc.id, ...groupDoc.data() } as Group) : null;

        set({
          activeStudent: student,
          activeStudentGroup: group,
          currentView: "student-dashboard",
        });

        // Set up real-time listener for this student's categories and grades
        get().subscribeToStudentData(student.id, student.groupId);

        return { success: true };
      } catch (err: any) {
        console.error("Error in student login:", err);
        if (err?.code === "permission-denied" || err?.message?.includes("permission") || err?.message?.includes("insufficient")) {
          return {
            success: false,
            error: "Error de permisos en la base de datos (Firestore). El administrador debe permitir lectura pública en las reglas de Firestore.",
          };
        }
        return {
          success: false,
          error: "Ocurrió un error al intentar ingresar al portal: " + (err?.message || "problema de conexión con el servidor."),
        };
      }
    } else {
      // Local fallback lookup
      // Check in all local students (across all teacher IDs, we can inspect all docente_students_* in localStorage)
      let allLocalStudents: Student[] = [];
      let allLocalGroups: Group[] = [];

      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith("docente_students_")) {
          try {
            const data = JSON.parse(localStorage.getItem(key) || "[]");
            allLocalStudents = [...allLocalStudents, ...data];
          } catch (e) {}
        }
        if (key && key.startsWith("docente_groups_")) {
          try {
            const data = JSON.parse(localStorage.getItem(key) || "[]");
            allLocalGroups = [...allLocalGroups, ...data];
          } catch (e) {}
        }
      }

      if (allLocalStudents.length === 0) {
        return {
          success: false,
          error: "No se encontraron alumnos en la base de datos de este dispositivo. Si el profesor creó a los alumnos en otra computadora o teléfono, es indispensable configurar Firebase para que los datos se sincronicen en la nube.",
        };
      }

      // Find matched student case-insensitively
      const matchedStudent = allLocalStudents.find((s) => {
        const stuMat = (s.matricula || "").trim().toUpperCase();
        const stuCode = (s.accessCode || "").trim().toUpperCase().replace(/\s+/g, "");
        return stuMat === trimmedMatricula.toUpperCase() && stuCode === trimmedCode;
      });

      if (!matchedStudent) {
        // Check if at least matricula matches to give a more helpful message
        const matriculaExists = allLocalStudents.some(
          (s) => (s.matricula || "").trim().toUpperCase() === trimmedMatricula.toUpperCase()
        );
        if (matriculaExists) {
          return { success: false, error: "Código de acceso incorrecto. Verifica el código proporcionado por tu profesor." };
        }
        return { success: false, error: "Matrícula no encontrada en el sistema." };
      }

      const matchedGroup = allLocalGroups.find((g) => g.id === matchedStudent.groupId) || null;

      // Also grab teacherId to get categories, grades, activities, and attendances
      let studentCats: Category[] = [];
      let studentGrades: Grade[] = [];
      let studentActivities: Activity[] = [];
      let studentAttendances: Attendance[] = [];

      if (matchedGroup) {
        const teacherId = matchedGroup.teacherId;
        const localCats = JSON.parse(localStorage.getItem(`docente_categories_${teacherId}`) || "[]");
        const localGrades = JSON.parse(localStorage.getItem(`docente_grades_${teacherId}`) || "[]");
        const localActivities = JSON.parse(localStorage.getItem(`docente_activities_${teacherId}`) || "[]");
        const localAttendances = JSON.parse(localStorage.getItem(`docente_attendances_${teacherId}`) || "[]");

        studentCats = localCats.filter((c: Category) => c.groupId === matchedStudent.groupId);
        studentGrades = localGrades.filter((g: Grade) => g.studentId === matchedStudent.id);
        studentActivities = localActivities.filter((a: Activity) => a.groupId === matchedStudent.groupId);
        studentAttendances = localAttendances.filter((a: Attendance) => a.groupId === matchedStudent.groupId);
      }

      set({
        activeStudent: matchedStudent,
        activeStudentGroup: matchedGroup,
        activeStudentCategories: studentCats,
        activeStudentGrades: studentGrades,
        activeStudentActivities: studentActivities,
        activeStudentAttendances: studentAttendances,
        currentView: "student-dashboard",
      });

      return { success: true };
    }
  },

  logoutStudent: () => {
    clearStudentPortalSubscriptions();
    set({
      activeStudent: null,
      activeStudentGroup: null,
      activeStudentCategories: [],
      activeStudentGrades: [],
      activeStudentActivities: [],
      activeStudentAttendances: [],
      currentView: "landing",
    });
  },

  // Subscribe to updates for student
  subscribeToStudentData: (studentId, groupId) => {
    if (isLocalStorageFallback || !db) return;

    if (activeSubscribedStudentId === studentId && studentPortalUnsubscribers.length > 0) {
      return;
    }

    // Clear existing student listeners
    clearStudentPortalSubscriptions();
    clearTeacherSubscriptions(); // Clear teacher subscriptions just in case
    lastSubscribedGroupIds = [];
    activeSubscribedStudentId = studentId;

    try {
      // 1. Subscribe to Categories for student's group
      const catsQuery = query(collection(db, "categories"), where("groupId", "==", groupId));
      const unsubCats = onSnapshot(catsQuery, (snapshot) => {
        const cats: Category[] = [];
        snapshot.forEach((doc) => {
          cats.push({ id: doc.id, ...doc.data() } as Category);
        });
        set({ activeStudentCategories: cats });
      });

      // 2. Subscribe to Grades for this student
      const gradesQuery = query(collection(db, "grades"), where("studentId", "==", studentId));
      const unsubGrades = onSnapshot(gradesQuery, (snapshot) => {
        const gradesList: Grade[] = [];
        snapshot.forEach((doc) => {
          gradesList.push({ id: doc.id, ...doc.data() } as Grade);
        });
        set({ activeStudentGrades: gradesList });
      });

      // 3. Subscribe to Activities for this student's group
      const activitiesQuery = query(collection(db, "activities"), where("groupId", "==", groupId));
      const unsubActivities = onSnapshot(activitiesQuery, (snapshot) => {
        const activitiesList: Activity[] = [];
        snapshot.forEach((doc) => {
          activitiesList.push({ id: doc.id, ...doc.data() } as Activity);
        });
        set({ activeStudentActivities: activitiesList });
      });

      // 4. Subscribe to Attendances for this student's group
      const attendancesQuery = query(collection(db, "attendances"), where("groupId", "==", groupId));
      const unsubAttendances = onSnapshot(attendancesQuery, (snapshot) => {
        const attendancesList: Attendance[] = [];
        snapshot.forEach((doc) => {
          attendancesList.push({ id: doc.id, ...doc.data() } as Attendance);
        });
        set({ activeStudentAttendances: attendancesList });
      });

      // 5. Subscribe to Student document (for live manualFinalGrade / manualStatus updates)
      const unsubStudent = onSnapshot(doc(db, "students", studentId), (docSnap) => {
        if (docSnap.exists()) {
          set({ activeStudent: { id: docSnap.id, ...docSnap.data() } as Student });
        }
      });

      // 6. Subscribe to Group document (for live requiredAttendancePercentage updates)
      const unsubGroup = onSnapshot(doc(db, "groups", groupId), (docSnap) => {
        if (docSnap.exists()) {
          set({ activeStudentGroup: { id: docSnap.id, ...docSnap.data() } as Group });
        }
      });

      studentPortalUnsubscribers.push(
        unsubCats,
        unsubGrades,
        unsubActivities,
        unsubAttendances,
        unsubStudent,
        unsubGroup
      );
    } catch (e) {
      console.error("Error subscribing to student portal data:", e);
    }
  },
}));
