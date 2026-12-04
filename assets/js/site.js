(function () {
  var root = document.documentElement;

  // Light / dark toggle. The initial theme is set inline in <head>.
  var themeToggle = document.querySelector(".theme-toggle");
  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", next);
      localStorage.setItem("theme", next);
    });
  }

  // Follow the OS setting until the user picks a theme themselves.
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function (e) {
    if (!localStorage.getItem("theme")) {
      root.setAttribute("data-theme", e.matches ? "dark" : "light");
    }
  });

  // Mobile navigation drawer.
  var menuToggle = document.querySelector(".menu-toggle");
  var scrim = document.querySelector(".scrim");
  function setNav(open) {
    document.body.classList.toggle("nav-open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
    scrim.hidden = !open;
  }
  if (menuToggle && scrim) {
    menuToggle.addEventListener("click", function () {
      setNav(!document.body.classList.contains("nav-open"));
    });
    scrim.addEventListener("click", function () { setNav(false); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") setNav(false);
    });
  }

  // Keep the active link visible in a long sidebar.
  var active = document.querySelector(".sidebar .is-active");
  if (active && active.scrollIntoView) {
    active.scrollIntoView({ block: "center" });
  }

  // Heading anchors so sections can be linked to directly.
  document.querySelectorAll(".prose h2[id], .prose h3[id], .prose h4[id]").forEach(function (h) {
    var a = document.createElement("a");
    a.className = "heading-anchor";
    a.href = "#" + h.id;
    a.setAttribute("aria-label", "Link to this section");
    a.textContent = "#";
    h.appendChild(a);
  });
})();
