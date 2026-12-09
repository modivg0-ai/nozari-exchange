import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cfg = window.NOZARI_SUPABASE;
const loginBox = document.querySelector("#login");
const workspace = document.querySelector("#workspace");
const errorBox = document.querySelector("#login-error");
const message = document.querySelector("#message");
const list = document.querySelector("#requests");
const recoveryButton = document.querySelector("#forgot-password");
let supabase;

function showError(error) { errorBox.textContent = error?.message || "خطا در اتصال. تنظیمات را بررسی کنید."; }
function setMessage(value) { message.textContent = value || ""; }

if (!cfg || !cfg.url || !cfg.anonKey || cfg.url.includes("YOUR-PROJECT")) {
  showError({message:"تنظیمات اتصال به پایگاه داده کامل نیست."});
  document.querySelector("#login-form").querySelector("button").disabled = true;
  recoveryButton.disabled = true;
} else {
  try {
    supabase = createClient(cfg.url, cfg.anonKey);
    document.querySelector("#login-form").addEventListener("submit", signIn);
    recoveryButton.addEventListener("click", sendRecovery);
    document.querySelector("#logout").addEventListener("click", signOut);
    document.querySelector("#refresh").addEventListener("click", loadRequests);
    supabase.auth.getSession().then(({data}) => data.session ? verifyAdmin() : null).catch(showError);
  } catch (error) {
    showError(error);
    recoveryButton.disabled = true;
  }
}

async function sendRecovery() {
  errorBox.textContent = "";
  const emailInput = document.querySelector("#email");
  const email = emailInput.value.trim();
  if (!email) {
    showError({message:"ابتدا ایمیل حساب مدیر را در کادر ایمیل وارد کنید."});
    emailInput.focus();
    return;
  }
  if (!emailInput.checkValidity()) {
    showError({message:"لطفاً یک نشانی ایمیل معتبر وارد کنید."});
    emailInput.focus();
    return;
  }
  if (!supabase) {
    showError({message:"اتصال سامانه آماده نیست. صفحه را تازه‌سازی کنید."});
    return;
  }
  recoveryButton.disabled = true;
  recoveryButton.textContent = "در حال ارسال لینک…";
  try {
    const redirectTo = new URL("reset-password.html", window.location.href).href;
    const {error} = await supabase.auth.resetPasswordForEmail(email, {redirectTo});
    if (error) throw error;
    showError({message:"درخواست بازیابی ثبت شد. اگر این ایمیل در سامانه باشد، پیام ارسال می‌شود؛ پوشه هرزنامه را هم بررسی کنید."});
  } catch (error) {
    showError(error);
  } finally {
    recoveryButton.disabled = false;
    recoveryButton.textContent = "رمز عبورم را فراموش کرده‌ام";
  }
}
async function signIn(event) {
  event.preventDefault();
  errorBox.textContent = "";
  const button = event.currentTarget.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const {error} = await supabase.auth.signInWithPassword({
      email: document.querySelector("#email").value.trim(),
      password: document.querySelector("#password").value
    });
    if (error) throw error;
    await verifyAdmin();
  } catch (error) {
    showError(error);
  } finally {
    button.disabled = false;
  }
}
async function verifyAdmin() {
  const {data:{user},error:userError} = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) return;
  const {data:profile,error} = await supabase.from("profiles").select("role,display_name").eq("id",user.id).single();
  if (error || profile?.role !== "admin") {
    await supabase.auth.signOut();
    loginBox.hidden = false; workspace.hidden = true;
    showError({message:"این حساب دسترسی مدیر ندارد. با مدیر سامانه تماس بگیرید."});
    return;
  }
  loginBox.hidden = true; workspace.hidden = false;
  document.querySelector("#who").textContent = profile.display_name || user.email;
  await loadRequests();
}
async function loadRequests() {
  setMessage("در حال دریافت درخواست‌ها…");
  const {data,error} = await supabase.from("requests").select("*").order("created_at",{ascending:false});
  if (error) { setMessage(error.message); return; }
  list.replaceChildren();
  if (!data.length) { list.textContent = "هنوز درخواستی ثبت نشده است."; setMessage(""); return; }
  for (const item of data) {
    const card = document.createElement("article"); card.className = "request";
    const top = document.createElement("div"); top.className = "request-top";
    const title = document.createElement("strong");
    title.textContent = (item.request_type === "topup" ? "شارژ موبایل" : "حواله") + " · " + item.request_code;
    const status = document.createElement("span"); status.textContent = item.status;
    top.append(title,status);
    const detail = document.createElement("p"); detail.className = "muted";
    detail.textContent = [item.amount + " " + item.currency,item.country,item.recipient,item.recipient_phone,item.payment_method].filter(Boolean).join(" · ");
    const controls = document.createElement("div"); controls.className = "controls";
    const select = document.createElement("select");
    for (const s of ["در انتظار بررسی","در حال بررسی","تکمیل شد","رد شد"]) {
      const option = document.createElement("option"); option.value=s; option.textContent=s; option.selected=s===item.status; select.append(option);
    }
    const save = document.createElement("button"); save.textContent="ثبت وضعیت";
    save.addEventListener("click",async()=>{
      save.disabled=true;
      const {error:updateError}=await supabase.from("requests").update({status:select.value,updated_at:new Date().toISOString()}).eq("id",item.id);
      save.disabled=false;
      if(updateError) setMessage(updateError.message); else {setMessage("وضعیت ذخیره شد."); await loadRequests();}
    });
    controls.append(select,save); card.append(top,detail,controls); list.append(card);
  }
  setMessage("تعداد درخواست‌ها: " + data.length);
}
async function signOut() { await supabase.auth.signOut(); workspace.hidden=true; loginBox.hidden=false; list.replaceChildren(); }
