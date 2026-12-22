// Minimal script: config-driven buttons/contact + footer year. No tracking, no credentials.
(function () {
  const cfg = window.APP_CONFIG || {};
  document.getElementById("year").textContent = new Date().getFullYear();
  if (cfg.businessName) {
    document.getElementById("brand").textContent = cfg.businessName;
  }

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
    if (cfg.contactEmail || cfg.whatsappNumber) {
      let html = "";
      if (cfg.whatsappNumber) {
        html += '<p>WhatsApp: <a href="https://wa.me/' + cfg.whatsappNumber + '">wa.me/' + cfg.whatsappNumber + '</a></p>';
      }
      if (cfg.contactEmail) {
        html += '<p>Email: <a href="mailto:' + cfg.contactEmail + '">' + cfg.contactEmail + '</a></p>';
      }
      contact.innerHTML = html;
    } else {
      contact.innerHTML = '<p class="note">Contact details coming soon.</p>';
    }
  }
})();
