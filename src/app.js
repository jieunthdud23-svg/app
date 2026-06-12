import {
  deleteAccount,
  deleteRecord,
  getCollection,
  getCurrentUser,
  getProfile,
  getPublicProfile,
  initializeService,
  isDemoMode,
  observeAuth,
  saveProfile,
  saveRecord,
  signIn,
  signOutUser,
  signUp,
} from "./firebase-service.js";

const app = document.querySelector("#app");
const toastRegion = document.querySelector("#toast-region");

const state = {
  user: null,
  profile: null,
  visits: [],
  prescriptions: [],
  page: "home",
  authView: "login",
  loading: false,
  service: null,
};

const bloodTypes = ["선택 안 함", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const navItems = [
  ["home", "⌂", "홈"],
  ["medical", "♥", "의료정보"],
  ["visits", "▣", "병원기록"],
  ["qr", "▦", "QR카드"],
  ["settings", "⚙", "설정"],
];

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function display(value, fallback = "등록되지 않음") {
  return value ? escapeHtml(value) : fallback;
}

function formatDate(value) {
  if (!value) return "날짜 없음";
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return escapeHtml(value);
  return new Intl.DateTimeFormat("ko-KR", { year: "numeric", month: "long", day: "numeric" }).format(date);
}

function isGitHubPages() {
  return location.hostname.endsWith(".github.io");
}

function publicShareUrl(shareId) {
  if (isGitHubPages()) {
    const baseUrl = new URL(".", document.baseURI);
    baseUrl.hash = `emergency=${encodeURIComponent(shareId)}`;
    return baseUrl.href;
  }
  return `${location.origin}/emergency/${encodeURIComponent(shareId)}`;
}

function publicShareId() {
  const hashMatch = location.hash.match(/^#emergency=([a-zA-Z0-9_-]+)$/);
  if (hashMatch) return hashMatch[1];
  return location.pathname.match(/^\/emergency\/([a-zA-Z0-9_-]+)\/?$/)?.[1] || null;
}

function toast(message, type = "normal") {
  const item = document.createElement("div");
  item.className = `toast ${type === "error" ? "error" : ""}`;
  item.textContent = message;
  toastRegion.append(item);
  setTimeout(() => item.remove(), 3400);
}

function friendlyError(error) {
  const code = error?.code || "";
  const messages = {
    "auth/invalid-credential": "이메일 또는 비밀번호를 확인해주세요.",
    "auth/email-already-in-use": "이미 가입된 이메일입니다.",
    "auth/invalid-email": "올바른 이메일 주소를 입력해주세요.",
    "auth/weak-password": "비밀번호는 6자 이상 입력해주세요.",
    "auth/requires-recent-login": "보안을 위해 다시 로그인한 뒤 탈퇴해주세요.",
    "auth/network-request-failed": "인터넷 연결을 확인해주세요.",
    "PERMISSION_DENIED": "데이터베이스 권한을 확인해주세요.",
  };
  return messages[code] || error?.message || "처리 중 오류가 발생했습니다.";
}

function setBusy(form, busy) {
  const button = form?.querySelector('button[type="submit"]');
  if (!button) return;
  button.disabled = busy;
  button.dataset.label ||= button.textContent;
  button.textContent = busy ? "처리 중..." : button.dataset.label;
}

async function loadUserData() {
  const [profile, visits, prescriptions] = await Promise.all([
    getProfile(),
    getCollection("visits"),
    getCollection("prescriptions"),
  ]);
  state.profile = profile || {};
  state.visits = visits.sort((a, b) => String(b.visitDate || "").localeCompare(String(a.visitDate || "")));
  state.prescriptions = prescriptions.sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

function renderAuth() {
  const signup = state.authView === "signup";
  app.innerHTML = `
    <main class="auth-shell">
      <section class="auth-hero" aria-label="안심콜 소개">
        <div class="brand-mark">+</div>
        <h1>위급한 순간,<br>내 의료정보를 한눈에.</h1>
        <p>혈액형, 알레르기, 복용약을 안전하게 관리하고 응급 QR 카드로 빠르게 보여주세요.</p>
      </section>
      <section class="auth-panel">
        <div class="auth-brand">
          <div class="brand-mark">+</div>
          <div><strong>안심콜</strong><span>나의 응급수첩</span></div>
        </div>
        <h2>${signup ? "응급수첩 만들기" : "다시 만나 반가워요"}</h2>
        <p class="auth-copy">${signup ? "기본 의료정보를 등록하면 바로 사용할 수 있습니다." : "내 의료정보를 확인하려면 로그인해주세요."}</p>
        ${isDemoMode() ? `<p class="demo-note">현재 데모 모드입니다. 아무 이메일과 비밀번호로 체험할 수 있으며, 입력 내용은 이 기기에만 저장됩니다.</p>` : ""}
        <form id="auth-form" class="form-stack">
          ${signup ? signupFields() : ""}
          <div class="field">
            <label for="email">이메일</label>
            <input id="email" name="email" type="email" autocomplete="email" required placeholder="name@example.com">
          </div>
          <div class="field">
            <label for="password">비밀번호</label>
            <input id="password" name="password" type="password" autocomplete="${signup ? "new-password" : "current-password"}" minlength="6" required placeholder="6자 이상 입력">
          </div>
          <button class="btn btn-primary btn-block" type="submit">${signup ? "가입하고 시작하기" : "로그인"}</button>
        </form>
        <p class="auth-switch">
          ${signup ? "이미 계정이 있나요?" : "처음 사용하시나요?"}
          <button id="auth-switch" class="text-button" type="button">${signup ? "로그인" : "회원가입"}</button>
        </p>
      </section>
    </main>
  `;

  document.querySelector("#auth-switch").addEventListener("click", () => {
    state.authView = signup ? "login" : "signup";
    renderAuth();
  });
  document.querySelector("#auth-form").addEventListener("submit", handleAuth);
}

function signupFields() {
  return `
    <div class="form-grid">
      <div class="field"><label for="name">이름</label><input id="name" name="name" required maxlength="30" autocomplete="name"></div>
      <div class="field"><label for="birthDate">생년월일</label><input id="birthDate" name="birthDate" type="date" required></div>
      <div class="field"><label for="gender">성별</label><select id="gender" name="gender" required><option value="">선택</option><option>여성</option><option>남성</option><option>기타</option><option>응답하지 않음</option></select></div>
      <div class="field"><label for="bloodType">혈액형</label><select id="bloodType" name="bloodType">${bloodTypes.map((v) => `<option value="${v === "선택 안 함" ? "" : v}">${v}</option>`).join("")}</select></div>
    </div>
    <div class="field"><label for="allergies">알레르기</label><textarea id="allergies" name="allergies" placeholder="예: 페니실린, 땅콩"></textarea></div>
    <div class="field"><label for="conditions">기저질환</label><textarea id="conditions" name="conditions" placeholder="예: 고혈압, 당뇨"></textarea></div>
    <div class="field"><label for="medications">현재 복용 약물</label><textarea id="medications" name="medications" placeholder="약 이름과 용량을 함께 적어주세요."></textarea></div>
  `;
}

async function handleAuth(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const values = Object.fromEntries(new FormData(form));
  setBusy(form, true);
  try {
    if (state.authView === "signup") {
      const { email, password, ...profile } = values;
      await signUp(email.trim(), password, profile);
      toast("응급수첩이 만들어졌습니다.");
      state.user = getCurrentUser();
      await loadUserData();
      state.page = "home";
      renderApp();
    } else {
      await signIn(values.email.trim(), values.password);
      toast("로그인했습니다.");
      state.user = getCurrentUser();
      await loadUserData();
      state.page = "home";
      renderApp();
    }
  } catch (error) {
    toast(friendlyError(error), "error");
  } finally {
    setBusy(form, false);
  }
}

function shell(content) {
  return `
    <div class="app-shell">
      <header class="topbar">
        <div class="topbar-brand"><div class="brand-mark">+</div><div><strong>안심콜</strong><small>응급수첩</small></div></div>
        <div class="user-chip">${display(state.profile?.name, "사용자")}님</div>
      </header>
      <nav class="bottom-nav" aria-label="주요 메뉴">
        ${navItems.map(([id, icon, label]) => `
          <button class="nav-item ${state.page === id ? "active" : ""}" data-page="${id}" type="button" ${state.page === id ? 'aria-current="page"' : ""}>
            <span class="nav-icon" aria-hidden="true">${icon}</span><span>${label}</span>
          </button>`).join("")}
      </nav>
      <main class="main">${content}</main>
    </div>
  `;
}

function medicalCard(profile = state.profile) {
  return `
    <article class="emergency-card">
      <p class="card-kicker">EMERGENCY MEDICAL CARD</p>
      <h2>${display(profile?.name, "이름 미등록")}</h2>
      <div class="medical-grid">
        <div class="medical-item"><span>혈액형</span><strong>${display(profile?.bloodType)}</strong></div>
        <div class="medical-item"><span>알레르기</span><strong>${display(profile?.allergies)}</strong></div>
        <div class="medical-item"><span>기저질환</span><strong>${display(profile?.conditions)}</strong></div>
        <div class="medical-item"><span>복용 약물</span><strong>${display(profile?.medications)}</strong></div>
      </div>
    </article>
  `;
}

function renderHome() {
  const latestVisit = state.visits[0];
  const latestPrescription = state.prescriptions[0];
  return shell(`
    <section class="page-head"><div><h1>안녕하세요, ${display(state.profile?.name, "사용자")}님</h1><p>오늘도 내 의료정보를 최신 상태로 유지해주세요.</p></div></section>
    ${medicalCard()}
    <h2 class="section-title">최근 기록</h2>
    <div class="summary-grid">
      <article class="panel">
        <div class="panel-head"><h3>최근 병원 방문</h3><span class="tag">병원</span></div>
        ${latestVisit ? `<p><strong>${display(latestVisit.hospital)}</strong><br>${formatDate(latestVisit.visitDate)} · ${display(latestVisit.department)}</p>` : `<p>아직 등록된 방문 기록이 없습니다.</p>`}
      </article>
      <article class="panel">
        <div class="panel-head"><h3>최근 처방약</h3><span class="tag tag-red">약</span></div>
        ${latestPrescription ? `<p><strong>${display(latestPrescription.medicineName)}</strong><br>${display(latestPrescription.dosage)}</p>` : `<p>아직 등록된 처방약 기록이 없습니다.</p>`}
      </article>
    </div>
  `);
}

function renderMedical() {
  const p = state.profile || {};
  return shell(`
    <section class="page-head"><div><h1>의료정보</h1><p>응급상황에서 꼭 필요한 정보만 정확하게 관리합니다.</p></div></section>
    <form id="profile-form" class="form-card form-stack">
      <div class="form-grid">
        <div class="field"><label for="name">이름</label><input id="name" name="name" required maxlength="30" value="${escapeHtml(p.name || "")}"></div>
        <div class="field"><label for="birthDate">생년월일</label><input id="birthDate" name="birthDate" type="date" value="${escapeHtml(p.birthDate || "")}"></div>
        <div class="field"><label for="gender">성별</label><select id="gender" name="gender">${["", "여성", "남성", "기타", "응답하지 않음"].map(v => `<option ${p.gender === v ? "selected" : ""}>${v || "선택"}</option>`).join("")}</select></div>
        <div class="field"><label for="bloodType">혈액형</label><select id="bloodType" name="bloodType">${bloodTypes.map(v => { const value = v === "선택 안 함" ? "" : v; return `<option value="${value}" ${p.bloodType === value ? "selected" : ""}>${v}</option>`; }).join("")}</select></div>
      </div>
      <div class="field"><label for="allergies">알레르기</label><textarea id="allergies" name="allergies" placeholder="없으면 '없음'이라고 입력해주세요.">${escapeHtml(p.allergies || "")}</textarea></div>
      <div class="field"><label for="conditions">기저질환</label><textarea id="conditions" name="conditions" placeholder="진단받은 질환을 입력해주세요.">${escapeHtml(p.conditions || "")}</textarea></div>
      <div class="field"><label for="medications">복용 약물</label><textarea id="medications" name="medications" placeholder="약 이름과 용량을 함께 입력해주세요.">${escapeHtml(p.medications || "")}</textarea></div>
      <p class="notice">저장하면 QR 응급카드의 공개 정보도 함께 갱신됩니다. 주민등록번호, 주소, 연락처 등 불필요한 개인정보는 입력하지 마세요.</p>
      <button class="btn btn-primary" type="submit">의료정보 저장</button>
    </form>
  `);
}

function renderVisits() {
  return shell(`
    <section class="page-head"><div><h1>병원·처방 기록</h1><p>최근 기록이 먼저 표시됩니다.</p></div><button class="btn btn-primary" data-add="visit" type="button">병원 기록 추가</button></section>
    <div class="record-grid">
      ${state.visits.length ? state.visits.map(visitCard).join("") : `<div class="empty-state">병원 방문 기록이 없습니다.<br>진료 후 바로 기록해두세요.</div>`}
    </div>
    <section class="page-head" style="margin-top:36px"><div><h2 style="margin:0">처방약 기록</h2></div><button class="btn btn-primary" data-add="prescription" type="button">처방약 추가</button></section>
    <div class="record-grid">
      ${state.prescriptions.length ? state.prescriptions.map(prescriptionCard).join("") : `<div class="empty-state">처방약 기록이 없습니다.</div>`}
    </div>
  `);
}

function visitCard(item) {
  return `<article class="record-card">
    <div class="record-head"><h3>${display(item.hospital)}</h3><span class="tag">${formatDate(item.visitDate)}</span></div>
    <div class="record-meta"><span class="tag tag-red">${display(item.department, "진료과 미등록")}</span></div>
    <p>${display(item.diagnosis, "진단 내용 없음")}</p>
    <div class="card-actions"><button class="btn btn-secondary" data-edit="visit" data-id="${item.id}">수정</button><button class="btn btn-danger" data-delete="visit" data-id="${item.id}">삭제</button></div>
  </article>`;
}

function prescriptionCard(item) {
  return `<article class="record-card">
    <div class="record-head"><h3>${display(item.medicineName)}</h3><span class="tag tag-red">처방약</span></div>
    <p><strong>복용 방법</strong><br>${display(item.dosage)}</p>
    <div class="record-meta"><span class="tag">${display(item.period, "기간 미등록")}</span><span class="tag">${display(item.hospital, "병원 미등록")}</span></div>
    <div class="card-actions"><button class="btn btn-secondary" data-edit="prescription" data-id="${item.id}">수정</button><button class="btn btn-danger" data-delete="prescription" data-id="${item.id}">삭제</button></div>
  </article>`;
}

function renderQr() {
  const shareId = state.profile?.shareId;
  const shareUrl = shareId ? publicShareUrl(shareId) : "";
  return shell(`
    <section class="page-head"><div><h1>응급 QR 카드</h1><p>구급대원이나 의료진이 QR을 스캔하면 핵심 정보만 확인할 수 있습니다.</p></div></section>
    <div class="qr-layout">
      <section class="qr-card">
        <h2>내 응급정보 QR</h2>
        <div id="qr-box" class="qr-box" aria-label="응급정보 QR 코드">${shareId ? "QR 코드를 만드는 중..." : "의료정보를 먼저 저장해주세요."}</div>
        ${shareId ? `<p class="share-url">${escapeHtml(shareUrl)}</p><div class="qr-actions"><button id="download-qr" class="btn btn-primary" type="button">QR 이미지 다운로드</button><button id="fullscreen-qr" class="btn btn-secondary" type="button">QR 크게 보기</button></div>` : ""}
      </section>
      <div>${medicalCard()}</div>
    </div>
    <p class="notice" style="margin-top:18px">QR 링크를 가진 사람은 로그인 없이 응급정보를 볼 수 있습니다. 꼭 필요한 의료정보만 공개하세요.</p>
  `);
}

function renderSettings() {
  return shell(`
    <section class="page-head"><div><h1>설정</h1><p>계정과 데이터 이용 상태를 관리합니다.</p></div></section>
    <div class="settings-list">
      <div class="settings-row"><div><strong>이메일</strong><span>${display(state.user?.email)}</span></div></div>
      <div class="settings-row"><div><strong>데이터 저장</strong><span>${isDemoMode() ? "데모 모드 · 이 기기에만 저장" : "Firebase Realtime Database"}</span></div></div>
      <div class="settings-row"><div><strong>로그아웃</strong><span>현재 기기에서 로그인 상태를 종료합니다.</span></div><button id="logout" class="btn btn-secondary">로그아웃</button></div>
      <div class="settings-row"><div><strong>회원 탈퇴</strong><span>계정과 저장된 모든 기록을 삭제합니다.</span></div><button id="delete-account" class="btn btn-danger">탈퇴하기</button></div>
    </div>
  `);
}

function renderApp() {
  const pages = {
    home: renderHome,
    medical: renderMedical,
    visits: renderVisits,
    qr: renderQr,
    settings: renderSettings,
  };
  app.innerHTML = (pages[state.page] || renderHome)();
  bindShellEvents();
  if (state.page === "qr" && state.profile?.shareId) createQr();
}

function bindShellEvents() {
  document.querySelectorAll("[data-page]").forEach((button) => {
    button.addEventListener("click", () => {
      state.page = button.dataset.page;
      renderApp();
      scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  document.querySelector("#profile-form")?.addEventListener("submit", handleProfileSave);
  document.querySelectorAll("[data-add]").forEach((button) => button.addEventListener("click", () => openRecordModal(button.dataset.add)));
  document.querySelectorAll("[data-edit]").forEach((button) => button.addEventListener("click", () => openRecordModal(button.dataset.edit, button.dataset.id)));
  document.querySelectorAll("[data-delete]").forEach((button) => button.addEventListener("click", () => handleRecordDelete(button.dataset.delete, button.dataset.id)));
  document.querySelector("#logout")?.addEventListener("click", handleLogout);
  document.querySelector("#delete-account")?.addEventListener("click", handleDeleteAccount);
  document.querySelector("#fullscreen-qr")?.addEventListener("click", () => document.querySelector("#qr-box")?.requestFullscreen?.());
}

async function handleProfileSave(event) {
  event.preventDefault();
  const form = event.currentTarget;
  setBusy(form, true);
  try {
    state.profile = await saveProfile({ ...state.profile, ...Object.fromEntries(new FormData(form)) });
    toast("의료정보를 저장했습니다.");
    renderApp();
  } catch (error) {
    toast(friendlyError(error), "error");
  } finally {
    setBusy(form, false);
  }
}

function openRecordModal(type, id = null) {
  const isVisit = type === "visit";
  const list = isVisit ? state.visits : state.prescriptions;
  const item = list.find((record) => record.id === id) || {};
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = `
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head"><h2 id="modal-title">${isVisit ? "병원 방문" : "처방약"} ${id ? "수정" : "추가"}</h2><button class="icon-button" data-close aria-label="닫기">×</button></div>
      <form id="record-form" class="form-stack">
        ${isVisit ? `
          <div class="field"><label for="hospital">병원명</label><input id="hospital" name="hospital" required maxlength="60" value="${escapeHtml(item.hospital || "")}"></div>
          <div class="form-grid"><div class="field"><label for="visitDate">방문일</label><input id="visitDate" name="visitDate" type="date" required value="${escapeHtml(item.visitDate || new Date().toISOString().slice(0,10))}"></div><div class="field"><label for="department">진료과</label><input id="department" name="department" maxlength="40" value="${escapeHtml(item.department || "")}"></div></div>
          <div class="field"><label for="diagnosis">진단 내용</label><textarea id="diagnosis" name="diagnosis">${escapeHtml(item.diagnosis || "")}</textarea></div>
        ` : `
          <div class="field"><label for="medicineName">약 이름</label><input id="medicineName" name="medicineName" required maxlength="80" value="${escapeHtml(item.medicineName || "")}"></div>
          <div class="field"><label for="dosage">복용 방법</label><textarea id="dosage" name="dosage" required placeholder="예: 아침, 저녁 식후 1정">${escapeHtml(item.dosage || "")}</textarea></div>
          <div class="form-grid"><div class="field"><label for="period">복용 기간</label><input id="period" name="period" maxlength="40" value="${escapeHtml(item.period || "")}" placeholder="예: 30일"></div><div class="field"><label for="hospital">처방 병원</label><input id="hospital" name="hospital" maxlength="60" value="${escapeHtml(item.hospital || "")}"></div></div>
        `}
        <button class="btn btn-primary" type="submit">${id ? "수정 내용 저장" : "기록 추가"}</button>
      </form>
    </section>`;
  document.body.append(backdrop);
  const close = () => backdrop.remove();
  backdrop.querySelector("[data-close]").addEventListener("click", close);
  backdrop.addEventListener("click", (event) => { if (event.target === backdrop) close(); });
  backdrop.querySelector("#record-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(form, true);
    try {
      await saveRecord(isVisit ? "visits" : "prescriptions", Object.fromEntries(new FormData(form)), id);
      await loadUserData();
      close();
      renderApp();
      toast("기록을 저장했습니다.");
    } catch (error) {
      toast(friendlyError(error), "error");
      setBusy(form, false);
    }
  });
  backdrop.querySelector("input")?.focus();
}

async function handleRecordDelete(type, id) {
  if (!confirm("이 기록을 삭제할까요? 삭제 후에는 복구할 수 없습니다.")) return;
  try {
    await deleteRecord(type === "visit" ? "visits" : "prescriptions", id);
    await loadUserData();
    renderApp();
    toast("기록을 삭제했습니다.");
  } catch (error) {
    toast(friendlyError(error), "error");
  }
}

async function createQr() {
  const box = document.querySelector("#qr-box");
  if (!box) return;
  const url = publicShareUrl(state.profile.shareId);
  try {
    const { default: QRCode } = await import("https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm");
    box.textContent = "";
    const canvas = document.createElement("canvas");
    await QRCode.toCanvas(canvas, url, { width: 300, margin: 2, errorCorrectionLevel: "M", color: { dark: "#202124", light: "#ffffff" } });
    box.append(canvas);
    document.querySelector("#download-qr")?.addEventListener("click", () => {
      const link = document.createElement("a");
      link.download = "안심콜-응급QR.png";
      link.href = canvas.toDataURL("image/png");
      link.click();
    }, { once: true });
  } catch {
    box.innerHTML = `<p>QR 생성 도구를 불러오지 못했습니다.<br>인터넷 연결을 확인해주세요.</p>`;
  }
}

async function handleLogout() {
  await signOutUser();
  state.user = null;
  state.profile = null;
  renderAuth();
}

async function handleDeleteAccount() {
  const typed = prompt("모든 의료정보와 기록이 삭제됩니다. 계속하려면 '탈퇴'를 입력해주세요.");
  if (typed !== "탈퇴") return;
  try {
    await deleteAccount();
    state.user = null;
    state.profile = null;
    renderAuth();
    toast("계정과 모든 기록을 삭제했습니다.");
  } catch (error) {
    toast(friendlyError(error), "error");
  }
}

async function renderPublicPage(shareId) {
  app.innerHTML = `<div class="boot-screen"><div class="brand-mark">+</div><strong>응급정보 확인 중</strong></div>`;
  try {
    const profile = await getPublicProfile(shareId);
    app.innerHTML = `
      <main class="public-shell"><div class="public-wrap">
        <div class="public-alert"><strong>응급 의료정보</strong><br>본 내용은 사용자가 직접 입력한 참고 정보입니다.</div>
        ${profile ? medicalCard(profile) : `<div class="empty-state">응급정보를 찾을 수 없습니다.<br>QR 주소가 정확한지 확인해주세요.</div>`}
        <p class="public-footer">응급상황에서는 119에 신고하고 의료진의 판단을 따르세요.<br>안심콜 응급수첩</p>
      </div></main>`;
  } catch {
    app.innerHTML = `<main class="public-shell"><div class="public-wrap"><div class="empty-state">정보를 불러오지 못했습니다.<br>잠시 후 다시 시도해주세요.</div></div></main>`;
  }
}

async function start() {
  try {
    state.service = await initializeService();
    const shareId = publicShareId();
    if (shareId) {
      await renderPublicPage(shareId);
      return;
    }
    observeAuth(async (user) => {
      state.user = user;
      if (!user) {
        renderAuth();
        return;
      }
      try {
        await loadUserData();
        renderApp();
      } catch (error) {
        toast(friendlyError(error), "error");
        renderAuth();
      }
    });
  } catch (error) {
    app.innerHTML = `<main class="public-shell"><div class="public-wrap"><div class="empty-state"><strong>앱을 시작하지 못했습니다.</strong><br>${escapeHtml(friendlyError(error))}</div></div></main>`;
  }
}

start();
