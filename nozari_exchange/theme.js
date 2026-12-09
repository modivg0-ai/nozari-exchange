(() => {
  const KEY = "nozari-theme";
  const getSaved = () => localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  const apply = (mode) => {
    const safeMode = mode === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = safeMode;
    localStorage.setItem(KEY, safeMode);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", safeMode === "dark" ? "#10231d" : "#138365");
    const select = document.querySelector("#themeSelect");
    if (select && select.value !== safeMode) select.value = safeMode;
  };
  window.setNozariTheme = apply;
  apply(getSaved());
  document.addEventListener("DOMContentLoaded", () => {
    const select = document.querySelector("#themeSelect");
    if (select) {
      select.value = getSaved();
      select.addEventListener("change", () => apply(select.value));
    }
  });
})();