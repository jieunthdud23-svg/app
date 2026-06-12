const FIREBASE_VERSION = "12.14.0";
const CDN = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;

let modules;
let auth;
let database;
let currentUser;
let demoMode = false;

const DEMO_KEY = "ansimcall-demo-data-v1";
const demoSeed = {
  profile: {
    name: "김안심",
    email: "demo@ansimcall.kr",
    birthDate: "1958-04-18",
    gender: "여성",
    bloodType: "A+",
    allergies: "페니실린",
    conditions: "고혈압, 당뇨",
    medications: "메트포르민 500mg, 혈압약",
    shareId: "demo-emergency-card",
  },
  visits: {
    visit_demo_1: {
      hospital: "안심종합병원",
      visitDate: new Date().toISOString().slice(0, 10),
      department: "내과",
      diagnosis: "정기 혈압 및 혈당 검사",
      createdAt: Date.now(),
    },
  },
  prescriptions: {
    med_demo_1: {
      medicineName: "메트포르민 500mg",
      dosage: "아침, 저녁 식후 1정",
      period: "30일",
      hospital: "안심종합병원",
      createdAt: Date.now(),
    },
  },
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function getDemoData() {
  try {
    const stored = localStorage.getItem(DEMO_KEY);
    if (stored) return JSON.parse(stored);
  } catch {
    // Storage can be disabled in private browsing.
  }
  const initial = clone(demoSeed);
  setDemoData(initial);
  return initial;
}

function setDemoData(data) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(data));
  } catch {
    // The in-memory flow still works for the current page.
  }
}

async function loadConfig() {
  try {
    const response = await fetch(new URL("api/firebase-config", document.baseURI), { cache: "no-store" });
    if (!response.ok) return null;
    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) return null;
    const config = await response.json();
    return config?.apiKey && config?.databaseURL ? config : null;
  } catch {
    return null;
  }
}

async function loadModules() {
  if (modules) return modules;
  const [appModule, authModule, databaseModule] = await Promise.all([
    import(`${CDN}/firebase-app.js`),
    import(`${CDN}/firebase-auth.js`),
    import(`${CDN}/firebase-database.js`),
  ]);
  modules = { ...appModule, ...authModule, ...databaseModule };
  return modules;
}

export async function initializeService() {
  const forceDemo = new URLSearchParams(location.search).get("demo") === "1";
  const config = forceDemo ? null : await loadConfig();

  if (!config) {
    demoMode = true;
    currentUser = null;
    return { mode: "demo", configured: false };
  }

  const sdk = await loadModules();
  const app = sdk.initializeApp(config);
  auth = sdk.getAuth(app);
  database = sdk.getDatabase(app);
  await sdk.setPersistence(auth, sdk.browserLocalPersistence);
  return { mode: "firebase", configured: true };
}

export function isDemoMode() {
  return demoMode;
}

export function observeAuth(callback) {
  if (demoMode) {
    queueMicrotask(() => callback(currentUser));
    return () => {};
  }
  return modules.onAuthStateChanged(auth, (user) => {
    currentUser = user;
    callback(user);
  });
}

export async function signIn(email, password) {
  if (demoMode) {
    if (!email || !password) throw new Error("이메일과 비밀번호를 입력해주세요.");
    currentUser = { uid: "demo-user", email };
    return currentUser;
  }
  const credential = await modules.signInWithEmailAndPassword(auth, email, password);
  currentUser = credential.user;
  return currentUser;
}

export async function signUp(email, password, profile) {
  if (demoMode) {
    currentUser = { uid: "demo-user", email };
    const data = getDemoData();
    data.profile = { ...data.profile, ...profile, email, shareId: createShareId() };
    setDemoData(data);
    return currentUser;
  }

  const credential = await modules.createUserWithEmailAndPassword(auth, email, password);
  currentUser = credential.user;
  const shareId = createShareId();
  const savedProfile = { ...profile, email, shareId, createdAt: modules.serverTimestamp() };
  await modules.set(modules.ref(database, `users/${currentUser.uid}/profile`), savedProfile);
  await syncPublicProfile(savedProfile);
  return currentUser;
}

export async function signOutUser() {
  if (demoMode) {
    currentUser = null;
    return;
  }
  await modules.signOut(auth);
}

export async function deleteAccount() {
  if (!currentUser) return;
  if (demoMode) {
    localStorage.removeItem(DEMO_KEY);
    currentUser = null;
    return;
  }
  const profile = await getProfile();
  const updates = { [`users/${currentUser.uid}`]: null };
  if (profile?.shareId) updates[`publicEmergency/${profile.shareId}`] = null;
  await modules.update(modules.ref(database), updates);
  await modules.deleteUser(currentUser);
}

export function getCurrentUser() {
  return currentUser;
}

export async function getProfile() {
  if (!currentUser) return null;
  if (demoMode) return clone(getDemoData().profile);
  const snapshot = await modules.get(modules.ref(database, `users/${currentUser.uid}/profile`));
  return snapshot.exists() ? snapshot.val() : null;
}

export async function saveProfile(profile) {
  if (!currentUser) throw new Error("로그인이 필요합니다.");
  const safeProfile = {
    ...profile,
    shareId: profile.shareId || createShareId(),
    updatedAt: demoMode ? Date.now() : modules.serverTimestamp(),
  };

  if (demoMode) {
    const data = getDemoData();
    data.profile = safeProfile;
    setDemoData(data);
    return safeProfile;
  }

  await modules.set(modules.ref(database, `users/${currentUser.uid}/profile`), safeProfile);
  await syncPublicProfile(safeProfile);
  return safeProfile;
}

export async function getCollection(name) {
  if (!currentUser) return [];
  if (demoMode) {
    const collection = getDemoData()[name] || {};
    return Object.entries(collection).map(([id, value]) => ({ id, ...clone(value) }));
  }
  const snapshot = await modules.get(modules.ref(database, `users/${currentUser.uid}/${name}`));
  if (!snapshot.exists()) return [];
  return Object.entries(snapshot.val()).map(([id, value]) => ({ id, ...value }));
}

export async function saveRecord(name, record, id = null) {
  if (!currentUser) throw new Error("로그인이 필요합니다.");
  if (demoMode) {
    const data = getDemoData();
    data[name] ||= {};
    const recordId = id || `${name}_${Date.now()}`;
    data[name][recordId] = { ...record, createdAt: record.createdAt || Date.now(), updatedAt: Date.now() };
    setDemoData(data);
    return recordId;
  }
  const collectionRef = modules.ref(database, `users/${currentUser.uid}/${name}`);
  const recordRef = id ? modules.ref(database, `users/${currentUser.uid}/${name}/${id}`) : modules.push(collectionRef);
  await modules.set(recordRef, {
    ...record,
    createdAt: record.createdAt || modules.serverTimestamp(),
    updatedAt: modules.serverTimestamp(),
  });
  return recordRef.key;
}

export async function deleteRecord(name, id) {
  if (!currentUser) throw new Error("로그인이 필요합니다.");
  if (demoMode) {
    const data = getDemoData();
    if (data[name]) delete data[name][id];
    setDemoData(data);
    return;
  }
  await modules.remove(modules.ref(database, `users/${currentUser.uid}/${name}/${id}`));
}

export async function getPublicProfile(shareId) {
  if (demoMode) {
    const data = getDemoData();
    return data.profile?.shareId === shareId || shareId === "demo-emergency-card"
      ? toPublicProfile(data.profile)
      : null;
  }
  const snapshot = await modules.get(modules.ref(database, `publicEmergency/${shareId}`));
  return snapshot.exists() ? snapshot.val() : null;
}

async function syncPublicProfile(profile) {
  if (demoMode || !currentUser || !profile.shareId) return;
  await modules.set(
    modules.ref(database, `publicEmergency/${profile.shareId}`),
    {
      ...toPublicProfile(profile),
      ownerUid: currentUser.uid,
      updatedAt: modules.serverTimestamp(),
    },
  );
}

function toPublicProfile(profile) {
  return {
    name: profile.name || "",
    birthDate: profile.birthDate || "",
    gender: profile.gender || "",
    bloodType: profile.bloodType || "",
    allergies: profile.allergies || "",
    conditions: profile.conditions || "",
    medications: profile.medications || "",
  };
}

function createShareId() {
  if (globalThis.crypto?.randomUUID) {
    return crypto.randomUUID().replaceAll("-", "");
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}
