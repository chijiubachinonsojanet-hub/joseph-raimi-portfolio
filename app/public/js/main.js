(function () {
  "use strict";
  document.documentElement.classList.add("js");
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Header: scrolled state + mobile menu ---------- */
  var header = document.querySelector(".site-header");
  var onScroll = function () { if (header) header.classList.toggle("is-scrolled", window.scrollY > 8); };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  var toggle = document.querySelector(".nav__toggle");
  if (toggle) {
    toggle.addEventListener("click", function () {
      var open = document.body.classList.toggle("nav-open");
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    });
    document.querySelectorAll(".nav__menu a").forEach(function (a) {
      a.addEventListener("click", function () {
        document.body.classList.remove("nav-open");
        toggle.setAttribute("aria-expanded", "false");
      });
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && document.body.classList.contains("nav-open")) {
        document.body.classList.remove("nav-open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.focus();
      }
    });
  }

  /* ---------- Reveal on scroll ---------- */
  var reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && !reduceMotion) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    reveals.forEach(function (el) { io.observe(el); });
  } else {
    reveals.forEach(function (el) { el.classList.add("is-in"); });
  }

  /* ---------- Count-up stats ---------- */
  var counters = document.querySelectorAll("[data-count]");
  var runCount = function (el) {
    var target = parseInt(el.getAttribute("data-count"), 10) || 0;
    if (reduceMotion) { el.textContent = target; return; }
    var start = null, dur = 1600;
    var step = function (t) {
      if (!start) start = t;
      var p = Math.min((t - start) / dur, 1);
      el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  if ("IntersectionObserver" in window) {
    var co = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { runCount(en.target); co.unobserve(en.target); }
      });
    }, { threshold: 0.6 });
    counters.forEach(function (el) { co.observe(el); });
  } else {
    counters.forEach(runCount);
  }

  /* ---------- Gold dust in the footer ---------- */
  document.querySelectorAll(".dust").forEach(function (box) {
    if (reduceMotion) return;
    for (var i = 0; i < 38; i++) {
      var d = document.createElement("i");
      d.style.left = (Math.random() * 60) + "%";
      d.style.top = (35 + Math.random() * 65) + "%";
      d.style.animationDelay = (Math.random() * 7).toFixed(2) + "s";
      d.style.animationDuration = (5 + Math.random() * 5).toFixed(2) + "s";
      var s = (1 + Math.random() * 2).toFixed(1) + "px";
      d.style.width = s; d.style.height = s;
      box.appendChild(d);
    }
  });

  /* ---------- Toast ---------- */
  var toastEl;
  var toast = function (msg) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "toast";
      toastEl.setAttribute("role", "status");
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add("is-show");
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(function () { toastEl.classList.remove("is-show"); }, 2800);
  };

  /* Links whose destination isn't ready yet (social profiles, CV, demo...) */
  document.querySelectorAll("[data-todo]").forEach(function (el) {
    el.addEventListener("click", function (e) {
      e.preventDefault();
      toast(el.getAttribute("data-todo") || "Coming soon.");
    });
  });

  /* ---------- Lightbox for case-study figures ---------- */
  var figLinks = document.querySelectorAll(".fig a");
  if (figLinks.length) {
    var lb = document.createElement("div");
    lb.className = "lightbox";
    lb.setAttribute("role", "dialog");
    lb.setAttribute("aria-modal", "true");
    lb.setAttribute("aria-label", "Enlarged figure");
    lb.innerHTML = '<button type="button" aria-label="Close">&times;</button><div><img alt=""><p></p></div>';
    document.body.appendChild(lb);
    var lbImg = lb.querySelector("img"), lbCap = lb.querySelector("p"), lbBtn = lb.querySelector("button"), lastFocus;
    var close = function () { lb.classList.remove("is-open"); if (lastFocus) lastFocus.focus(); };
    figLinks.forEach(function (a) {
      a.addEventListener("click", function (e) {
        e.preventDefault();
        lastFocus = a;
        var img = a.querySelector("img");
        var cap = a.parentElement.querySelector("figcaption");
        lbImg.src = a.getAttribute("href");
        lbImg.alt = img ? img.alt : "";
        lbCap.textContent = cap ? cap.textContent : "";
        lb.classList.add("is-open");
        lbBtn.focus();
      });
    });
    lbBtn.addEventListener("click", close);
    lb.addEventListener("click", function (e) { if (e.target === lb) close(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && lb.classList.contains("is-open")) close(); });
  }

  /* ---------- Contact form ---------- */
  document.querySelectorAll("form[data-contact]").forEach(function (form) {
    var status = form.querySelector(".form__status");
    var btn = form.querySelector("button[type=submit]");
    var email = form.getAttribute("data-email");
    var say = function (msg, kind) {
      status.textContent = msg;
      status.className = "form__status" + (kind ? " is-" + kind : "");
    };
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      var payload = {};
      new FormData(form).forEach(function (v, k) { payload[k] = v; });
      payload.page = location.pathname;

      btn.disabled = true;
      say("Sending…");
      fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload)
      })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (j) {
            if (!r.ok) throw new Error(j.error || "Request failed");
            return j;
          });
        })
        .then(function () {
          form.reset();
          say(form.getAttribute("data-success") || "Thank you, your message has been sent.", "ok");
        })
        .catch(function (err) {
          say((err && err.message && err.message !== "Request failed" ? err.message + " " : "Something went wrong. ") +
            (email ? "You can also email " + email + " directly." : ""), "err");
        })
        .finally(function () { btn.disabled = false; });
    });
  });

  /* ---------- Blog: share + PDF ---------- */
  document.querySelectorAll("[data-share]").forEach(function (b) {
    b.addEventListener("click", function () {
      var payload = { title: document.title, url: location.href };
      if (navigator.share) { navigator.share(payload).catch(function () {}); return; }
      if (navigator.clipboard) {
        navigator.clipboard.writeText(location.href).then(function () { toast("Link copied to clipboard."); });
      } else { toast(location.href); }
    });
  });
  document.querySelectorAll("[data-print]").forEach(function (b) {
    b.addEventListener("click", function () { window.print(); });
  });

  /* ---------- Year ---------- */
  document.querySelectorAll("[data-year]").forEach(function (el) { el.textContent = new Date().getFullYear(); });
})();
