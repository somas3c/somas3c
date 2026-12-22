// Minimal config-driven site behavior. No tracking, credentials, or external requests.
(function () {
  const cfg = window.APP_CONFIG || {};
  document.documentElement.classList.add("js");

  const year = document.getElementById("year");
  if (year) year.textContent = new Date().getFullYear();

  const brand = document.getElementById("brand");
  if (brand && cfg.businessName) brand.textContent = cfg.businessName;

  function setupButton(id, url) {
    const el = document.getElementById(id);
    if (!el) return;
    if (url) {
      el.href = url;
      el.target = "_blank";
      el.rel = "noopener";
      el.classList.remove("disabled");
    } else {
      el.href = "#";
      el.classList.add("disabled");
      el.textContent = el.textContent + " (coming soon)";
      el.addEventListener("click", (e) => e.preventDefault());
    }
  }

  setupButton("marketer-cta", cfg.marketerFormUrl);
  setupButton("marketer-cta-2", cfg.marketerFormUrl);
  setupButton("dev-cta", cfg.developerFormUrl);
  setupButton("dev-cta-2", cfg.developerFormUrl);

  const note = document.getElementById("form-note");
  if (note && cfg.marketerFormUrl && cfg.developerFormUrl) {
    note.textContent = "Applications are open — choose a form above.";
  }

  const contact = document.getElementById("contact-details");
  if (contact) {
    while (contact.firstChild) contact.removeChild(contact.firstChild);

    function addContactLine(label, value, href) {
      const p = document.createElement("p");
      if (href) {
        const a = document.createElement("a");
        a.href = href;
        a.textContent = value;
        p.appendChild(document.createTextNode(label));
        p.appendChild(a);
      } else {
        p.textContent = label + value;
      }
      contact.appendChild(p);
    }

    if (cfg.contactEmail) addContactLine("Email: ", cfg.contactEmail, "mailto:" + cfg.contactEmail);
    if (cfg.whatsappNumber) addContactLine("WhatsApp: ", cfg.whatsappNumber, "https://wa.me/" + cfg.whatsappNumber);
    if (cfg.payoutMethods) addContactLine("Payout methods: ", cfg.payoutMethods);

    if (!contact.children.length) {
      const p = document.createElement("p");
      p.className = "note";
      p.textContent = "Contact details coming soon.";
      contact.appendChild(p);
    }
  }

  const revealItems = document.querySelectorAll(".reveal");
  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!reduceMotion && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    revealItems.forEach((el) => observer.observe(el));
  } else {
    revealItems.forEach((el) => el.classList.add("visible"));
  }
})();
