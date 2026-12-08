(() => {
  const KEY = "nozari-theme";
  const saved = localStorage.getItem(KEY);
  const initial = saved === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = initial;
  const paint = (mode, button) => {
    document.documentElement.dataset.theme = mode;
    localStorage.setItem(KEY, mode);
    if (button) {
      button.textContent = mode === "dark" ? "☀️ حالت روشن" : "🌙 حالت تاریک";
      button.setAttribute("aria-label", mode === "dark" ? "فعال‌کردن حالت روشن" : "فعال‌کردن حالت تاریک");
      button.setAttribute("aria-pressed", String(mode === "dark"));
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", mode === "dark" ? "#101827" : "#101b31");
  };
  document.addEventListener("DOMContentLoaded", () => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "theme-toggle";
    button.addEventListener("click", () => paint(document.documentElement.dataset.theme === "dark" ? "light" : "dark", button));
    const host = document.querySelector(".actions") || document.querySelector(".app-header") || document.querySelector(".auth-brand") || document.body;
    host.append(button);
    paint(document.documentElement.dataset.theme || "light", button);
  });
})();