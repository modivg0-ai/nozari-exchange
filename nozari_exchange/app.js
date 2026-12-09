const $ = (selector) => document.querySelector(selector);
const config = window.NOZARI_SUPABASE;
const supabaseLib = window.supabase;
let db = null;
let currentUser = null;

function showError(message) {
  alert(message || "خطایی رخ داد. دوباره تلاش کنید.");
}
function getClient() {
  if (!config?.url || !config?.anonKey || !supabaseLib?.createClient) {
    showError("تنظیمات اتصال به پایگاه داده بارگذاری نشده است. صفحه را دوباره باز کنید.");
    return null;
  }
  if (!db) db = supabaseLib.createClient(config.url, config.anonKey);
  return db;
}

// جلوگیری از کپی‌کردن متن‌های برنامه؛ ورود و تایپ در کادرها همچنان فعال است.
document.addEventListener("copy", (event) => event.preventDefault(), true);
document.addEventListener("cut", (event) => event.preventDefault(), true);
document.addEventListener("contextmenu", (event) => event.preventDefault(), true);
document.addEventListener("dragstart", (event) => event.preventDefault(), true);
document.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && ["c", "x", "a"].includes(event.key.toLowerCase())) {
    event.preventDefault();
  }
}, true);

// دریافت لینک احراز هویت اندروید (برای سازگاری با نشست‌های قبلی)
window.handleNozariAuthCallback = async function (rawUrl) {
  const client = getClient();
  if (!client) return;
  try {
    const callbackUrl = new URL(rawUrl);
    const query = callbackUrl.searchParams;
    const fragment = new URLSearchParams(callbackUrl.hash.replace(/^#/, ""));
    const authError = query.get("error_description") || fragment.get("error_description");
    if (authError) throw new Error(decodeURIComponent(authError.replace(/\+/g, " ")));
    const code = query.get("code");
    if (code) {
      const { error } = await client.auth.exchangeCodeForSession(code);
      if (error) throw error;
    } else {
      const accessToken = fragment.get("access_token") || query.get("access_token");
      const refreshToken = fragment.get("refresh_token") || query.get("refresh_token");
      if (!accessToken || !refreshToken) throw new Error("لینک تأیید کامل نیست.");
      const { error } = await client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
      if (error) throw error;
    }
    alert("ورود با موفقیت انجام شد.");
    location.href = "dashboard.html";
  } catch (error) {
    showError(error.message || "ورود انجام نشد.");
  }
};

function faNum(value) {
  return new Intl.NumberFormat("fa-IR").format(value ?? 0);
}

if ($("#hamb")) {
  $("#hamb").onclick = () => document.querySelector(".top nav")?.classList.toggle("mobile-open");
}

function normalizePhone(value) {
  const persianDigits = "۰۱۲۳۴۵۶۷۸۹";
  const arabicDigits = "٠١٢٣٤٥٦٧٨٩";
  let phone = String(value || "").trim()
    .replace(/[۰-۹]/g, digit => String(persianDigits.indexOf(digit)))
    .replace(/[٠-٩]/g, digit => String(arabicDigits.indexOf(digit)))
    .replace(/[\s()-]/g, "");

  if (phone.startsWith("00")) phone = "+" + phone.slice(2);
  if (phone.startsWith("+98") && phone.slice(3).startsWith("0")) phone = "+98" + phone.slice(4);
  if (phone.startsWith("+93") && phone.slice(3).startsWith("0")) phone = "+93" + phone.slice(4);

  // شماره محلی ایران: 09xxxxxxxxx یا 9xxxxxxxxx
  if (/^09\d{9}$/.test(phone)) phone = "+98" + phone.slice(1);
  else if (/^9\d{9}$/.test(phone)) phone = "+98" + phone;

  // شماره محلی افغانستان: 07xxxxxxxx یا 7xxxxxxxx
  else if (/^07\d{8}$/.test(phone)) phone = "+93" + phone.slice(1);
  else if (/^7\d{8}$/.test(phone)) phone = "+93" + phone;

  return phone;
}

// ورود و ثبت‌نام: پیامک برای ایران/افغانستان، ایمیل برای سایر کشورها
if ($("#authForm")) {
  let mode = "login";
  let method = "email";
  let otpSent = false;
  const phoneInput = $("#identity");
  const otpGroup = $("#otpGroup");
  const otpInput = $("#otp");
  const emailGroup = $("#emailGroup");
  const emailInput = $("#email");
  const passwordInput = $("#password");
  const submitButton = $("#authSubmit");

  function refreshAuthView() {
    const phoneMode = method === "phone";
    phoneInput.closest(".field")?.toggleAttribute("hidden", !phoneMode);
    phoneInput.required = phoneMode;
    otpGroup.hidden = !phoneMode || !otpSent;
    otpInput.required = phoneMode && otpSent;
    emailGroup.hidden = phoneMode;
    emailInput.required = !phoneMode;
    passwordInput.required = !phoneMode;
    $("#authHint").textContent = phoneMode
      ? "شماره موبایل ایران یا افغانستان را وارد کنید."
      : "با ایمیل و رمز عبور وارد شوید یا حساب تازه بسازید.";
    submitButton.textContent = mode === "register" ? "ساخت حساب کاربری" : "ورود به حساب";
  }

  document.querySelectorAll("[data-method]").forEach(button => {
    button.addEventListener("click", () => {
      method = button.dataset.method;
      otpSent = false;
      $("#authForm").reset();
      phoneInput.disabled = false;
      document.querySelectorAll("[data-method]").forEach(x => x.classList.toggle("active", x === button));
      refreshAuthView();
    });
  });
  document.querySelectorAll("[data-tab]").forEach(button => {
    button.addEventListener("click", () => {
      mode = button.dataset.tab;
      otpSent = false;
      $("#authForm").reset();
      phoneInput.disabled = false;
      document.querySelectorAll("[data-tab]").forEach(x => x.classList.toggle("active", x === button));
      refreshAuthView();
    });
  });

  $("#authForm").addEventListener("submit", async event => {
    event.preventDefault();
    const client = getClient();
    if (!client) return;
    submitButton.disabled = true;
    try {
      if (method === "phone") {
        const phone = normalizePhone(phoneInput.value);
        if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error("شماره موبایل معتبر وارد کنید.");
        if (!otpSent) {
          const { error } = await client.auth.signInWithOtp({
            phone,
            options: { shouldCreateUser: true, data: { display_name: phone } }
          });
          if (error) throw error;
          otpSent = true;
          phoneInput.disabled = true;
          otpInput.required = true;
          refreshAuthView();
          otpInput.focus();
          return;
        }
        const token = otpInput.value.trim();
        if (!/^\d{4,8}$/.test(token)) throw new Error("کد پیامک‌شده را درست وارد کنید.");
        const { data, error } = await client.auth.verifyOtp({ phone, token, type: "sms" });
        if (error) throw error;
        if (!data.session) throw new Error("کد تأیید شد اما نشست ورود ساخته نشد.");
        location.href = "dashboard.html";
      } else {
        const email = emailInput.value.trim();
        const password = passwordInput.value;
        if (!email || password.length < 12) throw new Error("ایمیل معتبر و رمز عبور حداقل ۱۲ کاراکتری وارد کنید.");
        if (mode === "register") {
          const { data, error } = await client.auth.signUp({
            email, password,
            options: { emailRedirectTo: location.protocol === "https:" ? new URL("./login.html", location.href).href : "nozari://auth-callback" }
          });
          if (error) throw error;
          if (data.session) location.href = "dashboard.html";
          else showError("حساب ساخته شد. برای فعال‌سازی، لینک تأیید را در ایمیل خود باز کنید.");
        } else {
          const { error } = await client.auth.signInWithPassword({ email, password });
          if (error) throw error;
          location.href = "dashboard.html";
        }
      }
    } catch (error) {
      showError(error.message || "عملیات انجام نشد.");
    } finally {
      submitButton.disabled = false;
    }
  });

  $("#resendOtp").addEventListener("click", async () => {
    const client = getClient();
    if (!client) return;
    const phone = normalizePhone(phoneInput.value);
    const resend = $("#resendOtp");
    resend.disabled = true;
    try {
      const { error } = await client.auth.signInWithOtp({
        phone, options: { shouldCreateUser: true }
      });
      if (error) throw error;
      showError("کد تازه درخواست شد.");
    } catch (error) {
      showError(error.message || "ارسال دوباره کد انجام نشد.");
    } finally {
      resend.disabled = false;
    }
  });
  $("#forgotPassword")?.addEventListener("click", async () => {
    const client = getClient();
    if (!client) return;
    const email = emailInput.value.trim();
    if (!email) {
      showError("ابتدا آدرس ایمیل خود را وارد کنید.");
      emailInput.focus();
      return;
    }
    const button = $("#forgotPassword");
    button.disabled = true;
    try {
      const redirectTo = new URL("reset-password.html", location.href).href;
      const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      showError("اگر این ایمیل در سامانه ثبت شده باشد، لینک بازیابی گذرواژه برای آن ارسال می‌شود. صندوق ورودی و پوشه هرزنامه را بررسی کنید.");
    } catch (error) {
      showError(error.message || "ارسال لینک بازیابی انجام نشد.");
    } finally {
      button.disabled = false;
    }
  });
  refreshAuthView();
}

if ($("#welcome")) {
  const client = getClient();
  if (client) initializeDashboard(client);
}

async function initializeDashboard(client) {
  const { data, error } = await client.auth.getSession();
  if (error || !data.session) {
    location.replace("login.html");
    return;
  }
  currentUser = data.session.user;
  const accountLabel = currentUser.phone || currentUser.email || "مشتری";
  $("#welcome").textContent = accountLabel;
  if ($("#profileEmail")) $("#profileEmail").textContent = accountLabel;
  if ($("#homeName")) $("#homeName").textContent = accountLabel;
  document.querySelectorAll(".bottom-item").forEach((item) => {
    item.addEventListener("click", () => openAppTab(item.dataset.tab));
  });
  document.querySelectorAll("[data-open-tab]").forEach((item) => {
    item.addEventListener("click", () => openAppTab(item.dataset.openTab));
  });
  function openAppTab(tabId) {
    document.querySelectorAll(".app-screen").forEach((screen) => screen.classList.toggle("active", screen.id === tabId));
    document.querySelectorAll(".bottom-item").forEach((item) => item.classList.toggle("active", item.dataset.tab === tabId));
    window.scrollTo(0, 0);
  }
  const settingsPanel = $("#settingsPanel");
  const profileMenu = document.querySelector(".profile-menu");
  const profileCard = document.querySelector(".profile-card");
  const logoutButton = $("#logout");
  const showSettings = (show) => {
    if (settingsPanel) settingsPanel.hidden = !show;
    if (profileMenu) profileMenu.hidden = show;
    if (profileCard) profileCard.hidden = show;
    if (logoutButton) logoutButton.hidden = show;
    if (show) openAppTab("profileTab");
  };
  $("#openSettings")?.addEventListener("click", () => showSettings(true));
  $("#backToProfile")?.addEventListener("click", () => showSettings(false));
  const motionToggle = $("#motionToggle");
  const noticeToggle = $("#noticeToggle");
  const fontScale = $("#fontScale");
  if (motionToggle) {
    motionToggle.checked = localStorage.getItem("nozari-motion") !== "off";
    document.documentElement.classList.toggle("no-motion", !motionToggle.checked);
    motionToggle.addEventListener("change", () => {
      localStorage.setItem("nozari-motion", motionToggle.checked ? "on" : "off");
      document.documentElement.classList.toggle("no-motion", !motionToggle.checked);
    });
  }
  if (noticeToggle) {
    noticeToggle.checked = localStorage.getItem("nozari-notices") !== "off";
    noticeToggle.addEventListener("change", () => localStorage.setItem("nozari-notices", noticeToggle.checked ? "on" : "off"));
  }
  if (fontScale) {
    fontScale.value = localStorage.getItem("nozari-font-scale") || "normal";
    document.documentElement.dataset.fontScale = fontScale.value;
    fontScale.addEventListener("change", () => {
      localStorage.setItem("nozari-font-scale", fontScale.value);
      document.documentElement.dataset.fontScale = fontScale.value;
    });
  }
  $("#logout").addEventListener("click", async () => {
    await client.auth.signOut();
    location.replace("login.html");
  });

  $("#remitForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = event.submitter;
    if (button) button.disabled = true;
    const amountToman = Number($("#amount").value);
    if (!Number.isSafeInteger(amountToman) || amountToman < 1) {
      if (button) button.disabled = false;
      return showError("مبلغ را به تومان و به‌صورت عدد صحیح وارد کنید.");
    }
    const payload = {
      owner_id: currentUser.id,
      request_type: "remit",
      amount: amountToman,
      currency: "IRT",
      country: "ایران",
      recipient: $("#recipient").value.trim(),
      recipient_phone: $("#phone").value.trim(),
      payout_method: $("#payout").value,
      notes: $("#notes").value.trim()
    };
    const { error: insertError } = await client.from("requests").insert(payload);
    if (button) button.disabled = false;
    if (insertError) return showError(insertError.message);
    event.target.reset();
    await renderMine(client);
    showError("درخواست شما با موفقیت ثبت شد. مبلغ به تومان ذخیره شد؛ این ثبت درخواست به معنی پرداخت یا انتقال وجه نیست.");
  });

  $("#topupBtn").addEventListener("click", renderTopupForm);
  await renderMine(client);
}

async function renderMine(client) {
  const { data, error } = await client.from("requests")
    .select("*").eq("owner_id", currentUser.id).order("created_at", { ascending: false });
  if (error) return showError(error.message);
  $("#count").textContent = faNum(data.length);
  const container = $("#myRequests");
  container.replaceChildren();
  if (!data.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "هنوز درخواستی ثبت نکرده‌اید.";
    container.append(empty);
    return;
  }
  for (const request of data) {
    const article = document.createElement("article");
    article.className = "request-item";
    const header = document.createElement("header");
    const title = document.createElement("strong");
    title.textContent = (request.request_type === "topup" ? "شارژ موبایل" : "حواله") + " · " + request.request_code;
    const status = document.createElement("span");
    status.className = "status";
    status.textContent = request.status;
    header.append(title, status);
    const details = document.createElement("p");
    details.textContent = [
      faNum(request.amount) + " " + (request.currency === "IRT" ? "تومان" : request.currency),
      request.country,
      request.recipient,
      request.recipient_phone,
      request.operator
    ].filter(Boolean).join(" · ");
    article.append(header, details);
    container.append(article);
  }
}

function renderTopupForm() {
  const area = $("#topupArea");
  area.replaceChildren();
  const form = document.createElement("form");
  form.className = "topup-box";
  form.innerHTML = `
    <label for="tuPhone">شماره موبایل افغانستان</label>
    <input id="tuPhone" required placeholder="07xxxxxxxxx">
    <label for="tuOp">اپراتور</label>
    <select id="tuOp"><option>روشن</option><option>اتصالات</option><option>افغان بیسیم</option><option>سلام</option></select>
    <label for="tuAmount">مبلغ شارژ (AFN)</label>
    <input id="tuAmount" type="number" min="1" required placeholder="مبلغ">
    <button class="btn primary" type="submit">ثبت درخواست شارژ</button>`;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    button.disabled = true;
    const client = getClient();
    const { error } = await client.from("requests").insert({
      owner_id: currentUser.id,
      request_type: "topup",
      amount: Number($("#tuAmount").value),
      currency: "AFN",
      recipient_phone: $("#tuPhone").value.trim(),
      operator: $("#tuOp").value
    });
    button.disabled = false;
    if (error) return showError(error.message);
    area.replaceChildren();
    await renderMine(client);
    showError("درخواست شارژ ثبت شد؛ شارژ واقعی انجام نشده است.");
  });
  area.append(form);
}

// Trigger Android APK rebuild after phone OTP authentication and copy protection.
