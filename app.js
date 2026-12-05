// খামারী (Khamari) Interactive Frontend Demo Logic (Zero Backend)

const STORAGE_KEY = "khamari_demo_state_v2";

const DEFAULT_STATE = {
  lang: "bn",
  loggedIn: false,
  onboardingPlanPending: false,
  currentView: "welcome",
  authTab: "register",
  alertTab: "call",
  user: {
    name: "আব্দুল কাদের",
    phone: "01712345678",
    password: "Khamari@123",
    planId: null
  },
  chatMessages: null,
  projects: null,
  smsTimestamps: null
};

let state = loadState();
let callTimerInterval = null;
let callElapsedSeconds = 0;
let activeCallMode = null; // 'dialogue' | 'alert'
let pendingPaymentPlanId = null;
let selectedPaymentMethod = "bKash";
let toastTimer = null;

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return clone(DEFAULT_STATE);
    const parsed = JSON.parse(raw);
    return {
      ...clone(DEFAULT_STATE),
      ...parsed,
      user: { ...clone(DEFAULT_STATE.user), ...(parsed.user || {}) }
    };
  } catch {
    return clone(DEFAULT_STATE);
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function t(key) {
  const dict = window.KHAMARI_I18N[state.lang] || window.KHAMARI_I18N.bn;
  return dict[key] !== undefined ? dict[key] : key;
}

function getSelectedPlanOrNull() {
  if (!state.user.planId) return null;
  return window.KHAMARI_PLANS.find((p) => p.id === state.user.planId) || null;
}

function getActivePlan() {
  return getSelectedPlanOrNull() || window.KHAMARI_PLANS[0];
}

function getUserProjects() {
  if (!state.projects || !Array.isArray(state.projects)) {
    state.projects = clone(window.KHAMARI_DEFAULT_PROJECTS);
    saveState();
  }
  return state.projects;
}

function getChatMessages() {
  if (!state.chatMessages || !Array.isArray(state.chatMessages)) {
    state.chatMessages = clone(window.KHAMARI_DEMO_CHAT);
    saveState();
  }
  return state.chatMessages;
}

/* =========================================================
   INITIALIZATION
   ========================================================= */
document.addEventListener("DOMContentLoaded", () => {
  if (!state.smsTimestamps) {
    state.smsTimestamps = generateRandomSmsTimestamps();
    saveState();
  }

  setupAudioEvents();
  setupOutsideClicks();
  applyLanguage();

  if (state.loggedIn && state.currentView && state.currentView !== "welcome" && state.currentView !== "auth") {
    navigateTo(state.currentView, false);
  } else {
    state.loggedIn = false;
    navigateTo("welcome", false);
  }
});

function setupOutsideClicks() {
  document.addEventListener("click", (e) => {
    const wrapper = document.getElementById("profile-menu-wrapper");
    const dropdown = document.getElementById("profile-dropdown");
    if (wrapper && dropdown && !wrapper.contains(e.target)) {
      dropdown.classList.add("hidden");
      const btn = document.getElementById("profile-circle-btn");
      if (btn) btn.setAttribute("aria-expanded", "false");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!document.getElementById("call-modal").classList.contains("hidden")) {
        endCallPopup();
      }
      closePaymentModal();
      closeStartProjectModal();
      closeInfoModal();
    }
  });
}

/* =========================================================
   NAVIGATION & HEADER UI
   ========================================================= */
function navigateTo(viewName, persist = true) {
  const protectedViews = ["home", "chat", "subscription", "alerts", "projects", "profile"];
  if (protectedViews.includes(viewName) && !state.loggedIn) {
    viewName = "auth";
  }

  document.querySelectorAll(".page-view").forEach((v) => {
    v.classList.add("hidden");
    v.classList.remove("active");
  });

  const target = document.getElementById(`view-${viewName}`);
  if (target) {
    target.classList.remove("hidden");
    target.classList.add("active");
  }

  state.currentView = viewName;
  if (persist) saveState();

  const dropdown = document.getElementById("profile-dropdown");
  if (dropdown) dropdown.classList.add("hidden");

  updateHeaderState();
  renderCurrentViewData(viewName);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function handleLogoClick() {
  if (state.loggedIn) {
    navigateTo("home");
  } else {
    navigateTo("welcome");
  }
}

function updateHeaderState() {
  const profileWrapper = document.getElementById("profile-menu-wrapper");
  if (state.loggedIn) {
    profileWrapper.classList.remove("hidden");
    updateProfileBadgeUI();
  } else {
    profileWrapper.classList.add("hidden");
  }
}

function updateProfileBadgeUI() {
  const name = (state.user.name || "আব্দুল কাদের").trim();
  const initial = Array.from(name)[0] || "খ";
  const plan = getSelectedPlanOrNull();

  document.getElementById("profile-initials").textContent = initial.toUpperCase();
  document.getElementById("dropdown-user-name").textContent = name;
  document.getElementById("dropdown-user-plan").textContent = plan
    ? `${plan.name} (${plan[state.lang].priceDisplay})`
    : t("noPlanYet");
}

function toggleProfileDropdown(e) {
  e.stopPropagation();
  const dropdown = document.getElementById("profile-dropdown");
  const btn = document.getElementById("profile-circle-btn");
  const isHidden = dropdown.classList.contains("hidden");
  dropdown.classList.toggle("hidden", !isHidden);
  btn.setAttribute("aria-expanded", String(isHidden));
}

function openProfilePage() {
  navigateTo("profile");
}

function signOut() {
  endCallPopup(true);
  state.loggedIn = false;
  state.onboardingPlanPending = false;
  state.currentView = "welcome";
  saveState();
  navigateTo("welcome");
  showToast(t("toastSignedOut"));
}

function renderCurrentViewData(viewName) {
  if (viewName === "auth") {
    switchAuthTab(state.authTab || "register");
  } else if (viewName === "home") {
    renderHomeSummary();
  } else if (viewName === "chat") {
    renderChat();
  } else if (viewName === "subscription") {
    renderSubscriptionCards();
  } else if (viewName === "alerts") {
    switchAlertTab(state.alertTab || "call");
    renderAlertsMeta();
    renderSmsList();
  } else if (viewName === "projects") {
    renderProjects();
  } else if (viewName === "profile") {
    renderProfilePage();
  }
}

/* =========================================================
   BILINGUAL LANGUAGE MODE (BANGLA & ENGLISH)
   ========================================================= */
function setLanguage(lang) {
  state.lang = lang === "en" ? "en" : "bn";
  saveState();
  applyLanguage();
}

function applyLanguage() {
  document.documentElement.lang = state.lang;

  document.getElementById("lang-btn-bn").classList.toggle("active", state.lang === "bn");
  document.getElementById("lang-btn-en").classList.toggle("active", state.lang === "en");

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    const val = t(key);
    if (typeof val === "string") {
      el.textContent = val;
    }
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    const val = t(key);
    if (typeof val === "string") {
      el.setAttribute("placeholder", val);
    }
  });

  if (state.loggedIn) {
    updateProfileBadgeUI();
  }

  renderCurrentViewData(state.currentView);
  updateCallModalTexts();
}

/* =========================================================
   PAGE 2: REGISTER & LOGIN (BD PHONE & PASSWORD VALIDATION)
   ========================================================= */
function switchAuthTab(tab) {
  state.authTab = tab === "login" ? "login" : "register";
  saveState();

  const regTab = document.getElementById("tab-register");
  const loginTab = document.getElementById("tab-login");
  const regForm = document.getElementById("register-form");
  const loginForm = document.getElementById("login-form");

  const isRegister = state.authTab === "register";
  regTab.classList.toggle("active", isRegister);
  regTab.setAttribute("aria-selected", String(isRegister));
  loginTab.classList.toggle("active", !isRegister);
  loginTab.setAttribute("aria-selected", String(!isRegister));

  regForm.classList.toggle("hidden", !isRegister);
  loginForm.classList.toggle("hidden", isRegister);
  clearAuthErrors();
}

function clearAuthErrors() {
  document.querySelectorAll("#view-auth .field-error").forEach((el) => (el.textContent = ""));
  document.querySelectorAll("#view-auth input").forEach((el) => el.classList.remove("input-invalid"));
}

// Bangladeshi phone number checks:
// 1. Digits only (0-9)
// 2. Exactly 11 digits
// 3. Valid BD mobile operator prefix: 013, 014, 015, 016, 017, 018, 019
function checkBdPhoneRules(phone) {
  const val = phone.trim();
  return {
    digits: val.length > 0 && /^[0-9]+$/.test(val),
    length: val.length === 11,
    prefix: /^01[3-9]/.test(val)
  };
}

function updateBdPhoneRulesUI(inputId, listId) {
  const val = document.getElementById(inputId).value;
  const rules = checkBdPhoneRules(val);
  const list = document.getElementById(listId);
  if (!list) return;
  Object.keys(rules).forEach((key) => {
    const item = list.querySelector(`[data-rule="${key}"]`);
    if (item) item.classList.toggle("rule-ok", rules[key]);
  });
}

function validateBdPhone(phone) {
  const trimmed = phone.trim();
  if (!trimmed) return t("errPhoneRequired");
  if (!/^[0-9]+$/.test(trimmed)) return t("errPhoneDigits");
  if (!/^01[3-9]/.test(trimmed)) return t("errPhonePrefix");
  if (trimmed.length !== 11) return t("errPhoneLength");
  return "";
}

function checkPasswordRules(pwd) {
  return {
    length: pwd.length >= 8,
    upper: /[A-Z]/.test(pwd),
    lower: /[a-z]/.test(pwd),
    number: /[0-9]/.test(pwd),
    special: /[^A-Za-z0-9]/.test(pwd)
  };
}

function isPasswordValid(pwd) {
  const r = checkPasswordRules(pwd);
  return r.length && r.upper && r.lower && r.number && r.special;
}

function updatePasswordRulesUI(inputId, listId) {
  const pwd = document.getElementById(inputId).value;
  const rules = checkPasswordRules(pwd);
  const list = document.getElementById(listId);
  if (!list) return;
  Object.keys(rules).forEach((key) => {
    const item = list.querySelector(`[data-rule="${key}"]`);
    if (item) item.classList.toggle("rule-ok", rules[key]);
  });
}

function setFieldError(inputId, errId, msg) {
  const input = document.getElementById(inputId);
  const err = document.getElementById(errId);
  if (err) err.textContent = msg;
  if (input) input.classList.toggle("input-invalid", Boolean(msg));
}

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const isPwd = input.type === "password";
  input.type = isPwd ? "text" : "password";
  btn.textContent = isPwd ? "🙈" : "👁️";
}

function handleRegisterSubmit(e) {
  e.preventDefault();
  clearAuthErrors();

  const name = document.getElementById("reg-name").value.trim();
  const phone = document.getElementById("reg-phone").value.trim();
  const password = document.getElementById("reg-password").value;
  const confirm = document.getElementById("reg-confirm").value;

  let valid = true;

  if (!name) {
    setFieldError("reg-name", "err-reg-name", t("errNameRequired"));
    valid = false;
  }

  const phoneErr = validateBdPhone(phone);
  if (phoneErr) {
    setFieldError("reg-phone", "err-reg-phone", phoneErr);
    valid = false;
  }

  if (!password) {
    setFieldError("reg-password", "err-reg-password", t("errPwdRequired"));
    valid = false;
  } else if (!isPasswordValid(password)) {
    setFieldError("reg-password", "err-reg-password", t("errPwdRules"));
    valid = false;
  }

  if (!confirm) {
    setFieldError("reg-confirm", "err-reg-confirm", t("errConfirmRequired"));
    valid = false;
  } else if (confirm !== password) {
    setFieldError("reg-confirm", "err-reg-confirm", t("errConfirmMismatch"));
    valid = false;
  }

  if (!valid) return;

  // Fresh registration: ask which subscription plan they want
  state.user.name = name;
  state.user.phone = phone;
  state.user.password = password;
  state.user.planId = null;
  state.loggedIn = true;
  state.onboardingPlanPending = true;
  saveState();

  document.getElementById("register-form").reset();
  updateBdPhoneRulesUI("reg-phone", "reg-phone-rules");
  updatePasswordRulesUI("reg-password", "reg-pwd-rules");
  navigateTo("subscription");
  showToast(t("toastRegistered"));
}

function handleLoginSubmit(e) {
  e.preventDefault();
  clearAuthErrors();

  const phone = document.getElementById("login-phone").value.trim();
  const password = document.getElementById("login-password").value;

  let valid = true;

  const phoneErr = validateBdPhone(phone);
  if (phoneErr) {
    setFieldError("login-phone", "err-login-phone", phoneErr);
    valid = false;
  }

  if (!password) {
    setFieldError("login-password", "err-login-password", t("errPwdRequired"));
    valid = false;
  }

  if (!valid) return;

  // Demo login: enter and ask what subscription plan they want
  state.user.phone = phone;
  state.user.password = password;
  if (!state.user.name) {
    state.user.name = "আব্দুল কাদের";
  }
  state.loggedIn = true;
  state.onboardingPlanPending = true;
  saveState();

  document.getElementById("login-form").reset();
  navigateTo("subscription");
  showToast(t("toastLoggedIn"));
}

/* =========================================================
   PAGE 3: HOME SUMMARY
   ========================================================= */
function renderHomeSummary() {
  const plan = getActivePlan();
  const planInfo = plan[state.lang];
  const projects = getUserProjects();

  document.getElementById("home-user-greeting").textContent = state.user.name || "আব্দুল কাদের";
  // Plan name ALWAYS in English
  document.getElementById("home-active-plan-name").textContent = `${plan.name} (${planInfo.priceDisplay})`;
  document.getElementById("home-project-count-badge").textContent = t("activeProjectsCount")(projects.length);
}

/* =========================================================
   OPTION 1 & OPTION 4: CALL POPUP
   ========================================================= */
function setupAudioEvents() {
  const audio = document.getElementById("call-audio-player");

  audio.addEventListener("loadedmetadata", () => {
    document.getElementById("call-total-time").textContent = formatTime(audio.duration);
  });

  audio.addEventListener("timeupdate", () => {
    const cur = audio.currentTime || 0;
    const dur = audio.duration || 0;
    document.getElementById("call-current-time").textContent = formatTime(cur);
    if (dur > 0) {
      document.getElementById("call-total-time").textContent = formatTime(dur);
      document.getElementById("call-progress-fill").style.width = `${Math.min(100, (cur / dur) * 100)}%`;
    }
  });

  audio.addEventListener("play", () => {
    document.getElementById("call-waveform").classList.add("playing");
    document.getElementById("call-status-text").textContent = t("callConnected");
    document.getElementById("call-playpause-icon").textContent = "⏸️";
    document.getElementById("call-playpause-label").textContent = t("callPause");
  });

  audio.addEventListener("pause", () => {
    if (activeCallMode === "silent") return;
    document.getElementById("call-waveform").classList.remove("playing");
    if (!audio.ended) {
      document.getElementById("call-status-text").textContent = t("callPaused");
      document.getElementById("call-playpause-icon").textContent = "▶️";
      document.getElementById("call-playpause-label").textContent = t("callResume");
    }
  });

  audio.addEventListener("ended", () => {
    document.getElementById("call-waveform").classList.remove("playing");
    document.getElementById("call-status-text").textContent = t("callEnded");
    document.getElementById("call-playpause-icon").textContent = "🔁";
    document.getElementById("call-playpause-label").textContent = t("callResume");
    clearInterval(callTimerInterval);
  });
}

function startCallPopup(mode) {
  activeCallMode = mode; // 'dialogue' | 'alert' | 'silent'
  const modal = document.getElementById("call-modal");
  const audio = document.getElementById("call-audio-player");
  const progressWrap = document.getElementById("call-progress-wrap");
  const playPauseBtn = document.getElementById("call-playpause-btn");
  const muteBtn = document.getElementById("call-mute-btn");
  const waveform = document.getElementById("call-waveform");

  const isSilent = mode === "silent";
  document.getElementById("call-avatar-icon").textContent = mode === "alert" ? "🌧️" : "🌾";
  updateCallModalTexts();

  callElapsedSeconds = 0;
  document.getElementById("call-timer").textContent = "00:00";
  document.getElementById("call-current-time").textContent = "00:00";
  document.getElementById("call-total-time").textContent = "00:00";
  document.getElementById("call-progress-fill").style.width = "0%";

  audio.pause();
  audio.currentTime = 0;
  audio.muted = false;
  document.getElementById("call-mute-icon").textContent = "🔊";
  document.getElementById("call-mute-label").textContent = t("callMute");

  // Show only End Call button (no recorded audio) when triggered from Project Dashboard
  progressWrap.classList.toggle("hidden", isSilent);
  playPauseBtn.classList.toggle("hidden", isSilent);
  muteBtn.classList.toggle("hidden", isSilent);

  modal.classList.remove("hidden");
  clearInterval(callTimerInterval);

  if (isSilent) {
    audio.removeAttribute("src");
    audio.load();
    document.getElementById("call-status-text").textContent = t("callConnected");
    waveform.classList.add("playing");
    callTimerInterval = setInterval(() => {
      callElapsedSeconds++;
      document.getElementById("call-timer").textContent = formatTime(callElapsedSeconds);
    }, 1000);
    return;
  }

  const src = mode === "alert" ? "./assets/audio/call_alert.mp3" : "./assets/audio/khamari_dialogue.mp3";
  audio.src = src;
  audio.currentTime = 0;

  callTimerInterval = setInterval(() => {
    if (!audio.paused && !audio.ended) {
      callElapsedSeconds++;
      document.getElementById("call-timer").textContent = formatTime(callElapsedSeconds);
    }
  }, 1000);

  audio.play().catch(() => {
    document.getElementById("call-status-text").textContent = t("callPaused");
    document.getElementById("call-playpause-icon").textContent = "▶️";
    document.getElementById("call-playpause-label").textContent = t("callResume");
  });
}

function updateCallModalTexts() {
  if (!activeCallMode) return;
  if (activeCallMode === "alert") {
    document.getElementById("call-modal-title").textContent = t("callAlertModalTitle");
    document.getElementById("call-modal-subtitle").textContent = t("callAlertModalSub");
  } else {
    document.getElementById("call-modal-title").textContent = t("callDialogueTitle");
    document.getElementById("call-modal-subtitle").textContent = t("callDialogueSub");
  }
}

function toggleCallPlayPause() {
  const audio = document.getElementById("call-audio-player");
  if (audio.ended) {
    audio.currentTime = 0;
    callElapsedSeconds = 0;
    document.getElementById("call-timer").textContent = "00:00";
    audio.play();
    return;
  }
  if (audio.paused) {
    audio.play();
  } else {
    audio.pause();
  }
}

function toggleCallMute() {
  const audio = document.getElementById("call-audio-player");
  audio.muted = !audio.muted;
  document.getElementById("call-mute-icon").textContent = audio.muted ? "🔇" : "🔊";
  document.getElementById("call-mute-label").textContent = audio.muted ? t("callUnmute") : t("callMute");
}

function endCallPopup(silent = false) {
  const modal = document.getElementById("call-modal");
  const audio = document.getElementById("call-audio-player");
  clearInterval(callTimerInterval);
  audio.pause();
  audio.currentTime = 0;
  modal.classList.add("hidden");
  activeCallMode = null;
  if (!silent) {
    document.getElementById("call-waveform").classList.remove("playing");
  }
}

function formatTime(secs) {
  if (!isFinite(secs) || secs < 0) return "00:00";
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/* =========================================================
   OPTION 2: খামারী TEXT (Chat content ALWAYS stays in Bangla)
   ========================================================= */
function renderChat() {
  const container = document.getElementById("chat-messages");
  const messages = getChatMessages();
  const userName = state.user.name || "আব্দুল কাদের";

  container.innerHTML = "";
  messages.forEach((msg) => {
    const div = document.createElement("div");
    div.className = `chat-msg ${msg.role}`;

    const sender = document.createElement("div");
    sender.className = "chat-sender-label";
    sender.textContent = msg.role === "user" ? `${t("chatYou")} (${userName})` : t("chatAi");

    const bubble = document.createElement("div");
    bubble.className = "chat-bubble";
    // Always keep text chat in Bangla
    bubble.textContent = msg.customText || msg.bn;

    const time = document.createElement("div");
    time.className = "chat-time";
    time.textContent = msg.time || "";

    div.appendChild(sender);
    div.appendChild(bubble);
    div.appendChild(time);
    container.appendChild(div);
  });

  // Quick suggestion chips stay in Bangla
  const sugWrap = document.getElementById("chat-suggestions");
  sugWrap.innerHTML = "";
  window.KHAMARI_CHAT_SUGGESTIONS.forEach((q) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "suggestion-chip";
    btn.textContent = q;
    btn.onclick = () => {
      document.getElementById("chat-input").value = q;
      handleChatSend(new Event("submit"));
    };
    sugWrap.appendChild(btn);
  });

  container.scrollTop = container.scrollHeight;
}

function handleChatSend(e) {
  e.preventDefault();
  const input = document.getElementById("chat-input");
  const text = input.value.trim();
  if (!text) return;

  const messages = getChatMessages();
  const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  messages.push({ role: "user", time: nowStr, customText: text });
  saveState();
  input.value = "";
  renderChat();

  setTimeout(() => {
    const reply = generateDemoAiReply(text);
    messages.push({
      role: "ai",
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      customText: reply
    });
    saveState();
    renderChat();
  }, 500);
}

function generateDemoAiReply(userText) {
  const lower = userText.toLowerCase();
  // Always reply in Bangla for text chat
  if (lower.includes("ব্লাস্ট") || lower.includes("blast")) {
    return "ব্রি ধান৮৯-এ ব্লাস্ট রোগ হলে পাতায় প্রথমে ছোট বাদামি দাগ পড়ে যা পরে চোখের মতো আকার ধারণ করে। প্রতিরোধে জমিতে সুষম পটাশ সার দিন, পানি ধরে রাখুন এবং আক্রান্ত দেখলে কৃষি কর্মকর্তার পরামর্শে ট্রাইসাইক্লাজল গ্রুপের ছত্রাকনাশক স্প্রে করুন।";
  }
  if (lower.includes("খাবার") || lower.includes("বাছুর") || lower.includes("feed") || lower.includes("calf") || lower.includes("sahiwal")) {
    return "একটি বাড়ন্ত শাহীওয়াল বাছুরকে প্রতিদিন শরীরের ওজনের ২–৩% শুষ্ক খাবার দিন: কাঁচা নেপিয়ার বা ঘাস, প্রক্রিয়াজাত খড়, এবং ১–১.৫ কেজি দানাদার খাবার (গমের ভুসি, খৈল, ভুট্টা ভাঙা ও সামান্য লবণ)। সাথে সার্বক্ষণিক বিশুদ্ধ পানি নিশ্চিত করুন।";
  }
  if (lower.includes("এডব্লিউডি") || lower.includes("awd") || lower.includes("পাইপ")) {
    return "এডব্লিউডি (AWD) পদ্ধতির জন্য ২৫ সেমি লম্বা একটি প্লাস্টিক পাইপের নিচের ১৫ সেমি অংশে ছোট ছিদ্র করে জমিতে ১৫ সেমি গভীরে পুঁতে দিন। পাইপের ভেতরের পানি ১৫ সেমি নিচে নামলেই কেবল সেচ দিন—এতে ধানের ফলন ঠিক রেখেই ২০–৩০% সেচ খরচ বাঁচে।";
  }
  return "ধন্যবাদ, কাদের ভাই! আপনার প্রশ্নটি নোট করা হয়েছে। শিবগঞ্জের আবহাওয়া ও মাটির অবস্থা বিবেচনায় নিয়মিত ফসল পর্যবেক্ষণ করুন। প্রয়োজনে খামারী কলে সরাসরি ভয়েস পরামর্শও নিতে পারেন!";
}

function resetDemoChat() {
  state.chatMessages = clone(window.KHAMARI_DEMO_CHAT);
  saveState();
  renderChat();
}

/* =========================================================
   OPTION 3: SUBSCRIPTION TIERS & PAYMENT FLOW
   ========================================================= */
function renderSubscriptionCards() {
  const banner = document.getElementById("sub-onboarding-banner");
  if (banner) {
    banner.classList.toggle("hidden", !state.onboardingPlanPending);
  }

  const grid = document.getElementById("subscription-grid");
  grid.innerHTML = "";

  const currentPlan = getSelectedPlanOrNull();
  const currentRank = currentPlan ? currentPlan.rank : 0;

  window.KHAMARI_PLANS.forEach((plan) => {
    const info = plan[state.lang];
    const isCurrent = currentPlan && currentPlan.id === plan.id;
    const isLowerThanActive = currentRank > plan.rank;

    const card = document.createElement("div");
    card.className = `pricing-card${plan.featured ? " featured" : ""}${isCurrent ? " current-plan" : ""}`;

    if (isCurrent) {
      const tag = document.createElement("span");
      tag.className = "plan-top-tag active-tag";
      tag.textContent = t("activePlanTag");
      card.appendChild(tag);
    } else if (plan.featured) {
      const tag = document.createElement("span");
      tag.className = "plan-top-tag";
      tag.textContent = t("popularTag");
      card.appendChild(tag);
    }

    // Plan name is ALWAYS in English (Basic, Pro, Extreme)
    const title = document.createElement("h3");
    title.className = "pricing-tier-name";
    title.textContent = plan.name;

    const priceRow = document.createElement("div");
    priceRow.className = "pricing-price-row";
    priceRow.innerHTML = `<span class="pricing-amount">${info.priceDisplay}</span><span class="pricing-period">${t("perMonth")}</span>`;

    const ul = document.createElement("ul");
    ul.className = "pricing-features";
    info.features.forEach((f) => {
      const li = document.createElement("li");
      li.innerHTML = `<span class="${f.ok ? "feat-icon-yes" : "feat-icon-no"}">${f.ok ? "✓" : "✕"}</span><span>${f.text}</span>`;
      ul.appendChild(li);
    });

    const btn = document.createElement("button");
    btn.type = "button";

    if (isCurrent) {
      btn.className = "btn btn-outline btn-block";
      btn.disabled = true;
      btn.textContent = t("btnCurrentPlan");
    } else if (isLowerThanActive) {
      btn.className = "btn btn-lower-plan btn-block";
      btn.disabled = true;
      btn.textContent = t("btnLowerPlanLocked");
    } else {
      btn.className = "btn btn-primary btn-block";
      btn.textContent = t("btnGetPlan");
      btn.onclick = () => openPaymentModal(plan.id);
    }

    card.appendChild(title);
    card.appendChild(priceRow);
    card.appendChild(ul);
    card.appendChild(btn);
    grid.appendChild(card);
  });
}

function continueFromSubscriptionToHome() {
  if (!state.user.planId) {
    state.user.planId = "basic";
  }
  state.onboardingPlanPending = false;
  saveState();
  navigateTo("home");
}

function openPaymentModal(planId) {
  const plan = window.KHAMARI_PLANS.find((p) => p.id === planId);
  if (!plan) return;

  const currentPlan = getSelectedPlanOrNull();
  if (currentPlan && currentPlan.rank >= plan.rank) {
    return; // Prevent switching to same or lower plan
  }

  pendingPaymentPlanId = planId;
  selectedPaymentMethod = "bKash";

  document.getElementById("pay-plan-name").textContent = plan.name;
  document.getElementById("pay-plan-price").textContent = `${plan[state.lang].priceDisplay} ${t("perMonth")}`;

  document.getElementById("payment-step-select").classList.remove("hidden");
  document.getElementById("payment-step-success").classList.add("hidden");
  selectPaymentMethod("bKash");

  document.getElementById("payment-modal").classList.remove("hidden");
}

function selectPaymentMethod(method) {
  selectedPaymentMethod = method;
  document.querySelectorAll(".pay-method-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-method") === method);
  });
}

function confirmPayment() {
  const plan = window.KHAMARI_PLANS.find((p) => p.id === pendingPaymentPlanId);
  if (!plan) return;

  state.user.planId = plan.id;
  state.onboardingPlanPending = false;
  saveState();
  updateProfileBadgeUI();
  renderSubscriptionCards();

  const txId = `KHM-${Math.floor(100000 + Math.random() * 900000)}`;

  document.getElementById("pay-success-desc").textContent = t("paySuccessDesc")(plan.name, selectedPaymentMethod);
  document.getElementById("pay-receipt-box").innerHTML = `
    <div><strong>${t("payReceiptPlan")}:</strong> ${plan.name}</div>
    <div><strong>${t("payReceiptAmount")}:</strong> ${plan[state.lang].priceDisplay} ${t("perMonth")}</div>
    <div><strong>${t("payReceiptMethod")}:</strong> ${selectedPaymentMethod}</div>
    <div><strong>${t("payReceiptTxId")}:</strong> ${txId}</div>
  `;

  document.getElementById("payment-step-select").classList.add("hidden");
  document.getElementById("payment-step-success").classList.remove("hidden");
}

function finishPaymentSuccess() {
  closePaymentModal();
  navigateTo("home");
}

function closePaymentModal() {
  document.getElementById("payment-modal").classList.add("hidden");
  pendingPaymentPlanId = null;
}

/* =========================================================
   OPTION 4: ALERTS (SMS alert messages ALWAYS stay in Bangla)
   ========================================================= */
function switchAlertTab(tab) {
  state.alertTab = tab === "sms" ? "sms" : "call";
  saveState();

  const callTab = document.getElementById("tab-call-alert");
  const smsTab = document.getElementById("tab-sms-alert");
  const callPanel = document.getElementById("panel-call-alert");
  const smsPanel = document.getElementById("panel-sms-alert");

  const isCall = state.alertTab === "call";
  callTab.classList.toggle("active", isCall);
  callTab.setAttribute("aria-selected", String(isCall));
  smsTab.classList.toggle("active", !isCall);
  smsTab.setAttribute("aria-selected", String(!isCall));

  callPanel.classList.toggle("hidden", !isCall);
  smsPanel.classList.toggle("hidden", isCall);
}

function renderAlertsMeta() {
  const plan = getActivePlan();
  const planBadge = document.getElementById("call-alert-plan-badge");
  if (planBadge) {
    planBadge.textContent = plan.hasCallAlerts ? t("callAlertPlanIncluded") : t("callAlertPlanDemo");
  }
  const phoneDisplay = document.getElementById("sms-phone-display");
  if (phoneDisplay) {
    phoneDisplay.textContent = `📱 +88 ${state.user.phone || "01712345678"}`;
  }
}

function generateRandomSmsTimestamps() {
  const now = Date.now();
  const offsetsMinutes = [
    Math.floor(Math.random() * 50) + 12,
    Math.floor(Math.random() * 360) + 180,
    Math.floor(Math.random() * 1440) + 900
  ];
  return offsetsMinutes.map((mins) => now - mins * 60 * 1000);
}

function formatRandomTimestamp(epochMs) {
  const d = new Date(epochMs);
  const locale = state.lang === "bn" ? "bn-BD" : "en-US";
  return d.toLocaleString(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function refreshSmsTimestamps() {
  state.smsTimestamps = generateRandomSmsTimestamps();
  saveState();
  renderSmsList();
}

function renderSmsList() {
  const list = document.getElementById("sms-list");
  if (!list) return;
  if (!state.smsTimestamps || state.smsTimestamps.length < window.KHAMARI_SMS_ALERTS.length) {
    state.smsTimestamps = generateRandomSmsTimestamps();
    saveState();
  }

  list.innerHTML = "";
  window.KHAMARI_SMS_ALERTS.forEach((sms, idx) => {
    const card = document.createElement("article");
    card.className = "sms-card";

    const catText = state.lang === "bn" ? sms.categoryBn : sms.categoryEn;
    // SMS alert message ALWAYS remains in Bangla
    const bodyText = sms.bn;
    const tsText = formatRandomTimestamp(state.smsTimestamps[idx]);

    card.innerHTML = `
      <div class="sms-card-head">
        <div class="sms-sender">
          <span>${sms.icon}</span>
          <span>${t("smsSenderName")}</span>
          <span class="sms-cat-badge">${catText}</span>
        </div>
        <div class="sms-timestamp">🕒 ${tsText}</div>
      </div>
      <p class="sms-text">${bodyText}</p>
    `;
    list.appendChild(card);
  });
}

/* =========================================================
   OPTION 5: PROJECT DASHBOARD
   (Memory logs & advices ALWAYS stay in Bangla;
    End Project button; Ask for New Advice; Start Project w/o form)
   ========================================================= */
function renderProjects() {
  const projects = getUserProjects();
  const plan = getActivePlan();

  document.getElementById("project-quota-value").textContent = `${projects.length} / ${plan.maxProjects}`;

  const container = document.getElementById("projects-container");
  container.innerHTML = "";

  if (projects.length === 0) {
    container.innerHTML = `<div class="empty-projects-card"><p>${escapeHtml(t("emptyProjectsMsg"))}</p></div>`;
    return;
  }

  projects.forEach((proj) => {
    const card = document.createElement("article");
    card.className = "project-card";

    const header = document.createElement("div");
    header.className = "project-card-header";

    const titleGroup = document.createElement("div");
    titleGroup.className = "project-title-group";
    titleGroup.innerHTML = `
      <div class="project-emoji">${proj.emoji || "🌱"}</div>
      <div>
        <h3 class="project-title">${escapeHtml(proj.titleBn)}</h3>
        <div class="project-meta">${escapeHtml(proj.metaBn)}</div>
      </div>
    `;

    const actionsGroup = document.createElement("div");
    actionsGroup.className = "project-header-actions";

    const statusPill = document.createElement("span");
    statusPill.className = "project-status-pill";
    statusPill.textContent = t("projectActiveBadge");

    const endBtn = document.createElement("button");
    endBtn.type = "button";
    endBtn.className = "btn-end-project";
    endBtn.innerHTML = `✕ <span>${escapeHtml(t("btnEndProject"))}</span>`;
    endBtn.onclick = () => handleEndProject(proj.id, proj.titleBn);

    actionsGroup.appendChild(statusPill);
    actionsGroup.appendChild(endBtn);
    header.appendChild(titleGroup);
    header.appendChild(actionsGroup);

    const twoCol = document.createElement("div");
    twoCol.className = "project-two-col";

    // Column 1: Previous Memory Log (Always Bangla, NO add memory log input)
    const col1 = document.createElement("div");
    col1.className = "project-col";
    const col1Title = document.createElement("h4");
    col1Title.className = "project-col-title";
    col1Title.innerHTML = `<span>🗂️</span> <span>${escapeHtml(t("sectionMemoryLog"))}</span>`;
    col1.appendChild(col1Title);

    const timeline = document.createElement("ul");
    timeline.className = "memory-timeline";
    proj.memoryLogs.forEach((log) => {
      const li = document.createElement("li");
      li.className = "memory-item";
      li.innerHTML = `
        <div class="memory-date">${escapeHtml(log.dateBn)}</div>
        <div class="memory-text">${escapeHtml(log.customText || log.bn)}</div>
      `;
      timeline.appendChild(li);
    });
    col1.appendChild(timeline);

    // Column 2: New Advices to Follow (Always Bangla + Ask for New Advice button)
    const col2 = document.createElement("div");
    col2.className = "project-col";
    const col2Title = document.createElement("h4");
    col2Title.className = "project-col-title";
    col2Title.innerHTML = `<span>💡</span> <span>${escapeHtml(t("sectionNewAdvices"))}</span>`;
    col2.appendChild(col2Title);

    const advList = document.createElement("ul");
    advList.className = "advice-list";
    proj.advices.forEach((adv) => {
      const li = document.createElement("li");
      li.className = `advice-item${adv.done ? " done" : ""}`;

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.className = "advice-checkbox";
      cb.checked = Boolean(adv.done);
      cb.onchange = () => {
        adv.done = cb.checked;
        saveState();
        renderProjects();
      };

      const span = document.createElement("span");
      span.className = "advice-text";
      span.textContent = adv.customText || adv.bn;

      li.onclick = (ev) => {
        if (ev.target !== cb) {
          cb.checked = !cb.checked;
          cb.onchange();
        }
      };

      li.appendChild(cb);
      li.appendChild(span);
      advList.appendChild(li);
    });
    col2.appendChild(advList);

    // Ask for New Advice button (replaces add new memory log)
    const askWrap = document.createElement("div");
    askWrap.className = "ask-advice-wrap";
    const askBtn = document.createElement("button");
    askBtn.type = "button";
    askBtn.className = "btn-ask-advice";
    askBtn.innerHTML = `✨ <span>${escapeHtml(t("btnAskAdvice"))}</span>`;
    askBtn.onclick = () => handleAskNewAdvice(proj.id);
    askWrap.appendChild(askBtn);
    col2.appendChild(askWrap);

    twoCol.appendChild(col1);
    twoCol.appendChild(col2);
    card.appendChild(header);
    card.appendChild(twoCol);
    container.appendChild(card);
  });
}

function handleAskNewAdvice(projectId) {
  const projects = getUserProjects();
  const proj = projects.find((p) => p.id === projectId);
  if (!proj) return;

  const pool = window.KHAMARI_EXTRA_ADVICES[projectId] || window.KHAMARI_EXTRA_ADVICES.default;
  const existingTexts = new Set(proj.advices.map((a) => a.bn));
  const unseen = pool.filter((txt) => !existingTexts.has(txt));

  const nextText =
    unseen.length > 0
      ? unseen[0]
      : pool[proj.advices.length % pool.length];

  proj.advices.push({
    id: `adv-${Date.now()}`,
    done: false,
    bn: nextText
  });
  saveState();
  renderProjects();
  showToast(t("toastAdviceAdded"));
}

function handleEndProject(projectId, projectTitle) {
  if (!window.confirm(t("confirmEndProject")(projectTitle))) return;
  const projects = getUserProjects();
  state.projects = projects.filter((p) => p.id !== projectId);
  saveState();
  renderProjects();
  showToast(t("toastProjectEnded"));
}

function openStartProjectModal() {
  const projects = getUserProjects();
  const plan = getActivePlan();
  if (projects.length >= plan.maxProjects) {
    showToast(t("quotaReachedToast"));
    return;
  }

  const list = document.getElementById("preset-projects-list");
  list.innerHTML = "";
  const activeIds = new Set(projects.map((p) => p.id));

  // Include default projects if user previously ended them + preset projects
  const candidates = [...window.KHAMARI_DEFAULT_PROJECTS, ...window.KHAMARI_PRESET_PROJECTS];

  candidates.forEach((preset) => {
    const alreadyActive = activeIds.has(preset.id);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-proj-btn";
    btn.disabled = alreadyActive;
    btn.innerHTML = `
      <span class="preset-proj-emoji">${preset.emoji}</span>
      <span class="preset-proj-info">
        <strong>${escapeHtml(preset.titleBn)}</strong>
        <small>${escapeHtml(preset.metaBn)}</small>
      </span>
      <span class="preset-proj-go">${escapeHtml(alreadyActive ? t("presetAlreadyAdded") : t("presetStartBtn"))}</span>
    `;
    if (!alreadyActive) {
      btn.onclick = () => startPresetProject(preset);
    }
    list.appendChild(btn);
  });

  document.getElementById("start-project-modal").classList.remove("hidden");
}

function startPresetProject(preset) {
  const projects = getUserProjects();
  const plan = getActivePlan();
  if (projects.length >= plan.maxProjects) {
    showToast(t("quotaReachedToast"));
    closeStartProjectModal();
    return;
  }
  projects.push(clone(preset));
  saveState();
  closeStartProjectModal();
  renderProjects();
  showToast(t("toastProjectAdded"));
}

function closeStartProjectModal() {
  document.getElementById("start-project-modal").classList.add("hidden");
}

/* =========================================================
   PROFILE PAGE (Name, Phone, Active Plan, Change Password w/o Current)
   ========================================================= */
function renderProfilePage() {
  const name = state.user.name || "আব্দুল কাদের";
  const phone = state.user.phone || "01712345678";
  const initial = Array.from(name.trim())[0] || "খ";
  const plan = getActivePlan();
  const planInfo = plan[state.lang];

  document.getElementById("profile-big-avatar").textContent = initial.toUpperCase();
  document.getElementById("profile-display-name").textContent = name;
  document.getElementById("profile-display-phone").textContent = `+88 ${phone}`;
  // Plan name ALWAYS in English
  document.getElementById("profile-plan-title").textContent = `${plan.name} — ${planInfo.priceDisplay}${t("perMonth")}`;
  document.getElementById("profile-plan-details").textContent = planInfo.summary;

  document.getElementById("prof-name").value = name;
  document.getElementById("prof-phone").value = phone;

  ["err-prof-name", "err-prof-phone", "err-prof-new-pwd", "err-prof-confirm-pwd"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = "";
  });
  document.querySelectorAll("#view-profile input").forEach((el) => el.classList.remove("input-invalid"));
}

function handleProfileInfoSave(e) {
  e.preventDefault();
  const name = document.getElementById("prof-name").value.trim();
  const phone = document.getElementById("prof-phone").value.trim();

  let valid = true;
  setFieldError("prof-name", "err-prof-name", "");
  setFieldError("prof-phone", "err-prof-phone", "");

  if (!name) {
    setFieldError("prof-name", "err-prof-name", t("errNameRequired"));
    valid = false;
  }

  const phoneErr = validateBdPhone(phone);
  if (phoneErr) {
    setFieldError("prof-phone", "err-prof-phone", phoneErr);
    valid = false;
  }

  if (!valid) return;

  state.user.name = name;
  state.user.phone = phone;
  saveState();
  updateProfileBadgeUI();
  renderProfilePage();
  showToast(t("toastProfileSaved"));
}

function handlePasswordChange(e) {
  e.preventDefault();
  const newPwd = document.getElementById("prof-new-pwd").value;
  const confirmPwd = document.getElementById("prof-confirm-pwd").value;

  let valid = true;
  setFieldError("prof-new-pwd", "err-prof-new-pwd", "");
  setFieldError("prof-confirm-pwd", "err-prof-confirm-pwd", "");

  if (!newPwd) {
    setFieldError("prof-new-pwd", "err-prof-new-pwd", t("errPwdRequired"));
    valid = false;
  } else if (!isPasswordValid(newPwd)) {
    setFieldError("prof-new-pwd", "err-prof-new-pwd", t("errPwdRules"));
    valid = false;
  }

  if (!confirmPwd) {
    setFieldError("prof-confirm-pwd", "err-prof-confirm-pwd", t("errConfirmRequired"));
    valid = false;
  } else if (confirmPwd !== newPwd) {
    setFieldError("prof-confirm-pwd", "err-prof-confirm-pwd", t("errConfirmMismatch"));
    valid = false;
  }

  if (!valid) return;

  state.user.password = newPwd;
  saveState();
  document.getElementById("profile-password-form").reset();
  updatePasswordRulesUI("prof-new-pwd", "prof-pwd-rules");
  showToast(t("toastPasswordSaved"));
}

/* =========================================================
   FOOTER MODALS & TOAST
   ========================================================= */
function openInfoModal(type) {
  const modal = document.getElementById("info-modal");
  const titleEl = document.getElementById("info-modal-title");
  const bodyEl = document.getElementById("info-modal-body");

  if (type === "about") {
    titleEl.textContent = t("aboutTitle");
    bodyEl.innerHTML = t("aboutHtml");
  } else {
    titleEl.textContent = t("contactTitle");
    bodyEl.innerHTML = t("contactHtml");
  }

  modal.classList.remove("hidden");
}

function closeInfoModal() {
  document.getElementById("info-modal").classList.add("hidden");
}

function showToast(msg) {
  const toast = document.getElementById("toast");
  toast.textContent = msg;
  toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 3000);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
