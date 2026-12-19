/* Home first — the app always opens on the Home screen.
 *
 * Two things used to bring an older screen back when the app was opened again:
 *
 *  1. An installed app (Android, iOS, desktop) is rarely closed; it is only sent to the
 *     background. Opening it again shows the page exactly as it was left, so somebody who
 *     last changed a setting was greeted by the Settings screen instead of Home.
 *  2. A page that is reloaded or restored by the browser keeps its old address, including
 *     a "?tab=…" left there by a notification, a widget or a shortcut.
 *
 * So: a restored page forgets its old tab, and coming back to the app after being away
 * switches to Home. Work in progress is never interrupted — an open mini-app or dialog,
 * a half-typed field, or a trip the app itself started (file picker, share sheet, sign-in
 * or payment window) all keep the screen where it was.
 *
 * Loaded before assets/app.js, which reads the tab from the address when it starts. */
(function () {
  "use strict";
  if (window.MHSHomeFirst) return;

  var HOME = "home";
  /* Settings is never a screen to come back to; the other screens survive a short break. */
  var AWAY_SETTINGS_MS = 3 * 1000;
  var AWAY_OTHER_MS = 5 * 60 * 1000;
  /* A trip the app started itself (file picker, share, sign-in): it has to begin shortly
   * before the app is left, and may take this long. */
  var ERRAND_START_MS = 2 * 60 * 1000;
  var ERRAND_MS = 15 * 60 * 1000;

  /* 1 — Reload / restore. A brand-new visit has no history state yet, so a deliberate link
   *     such as /?tab=today (notification, widget) still opens its tab. A reloaded or restored
   *     page already carries the app's own state marker: drop the stale tab and open Home. */
  try {
    var url = new URL(location.href);
    if (url.searchParams.has("tab") && history.state && history.state.mhs) {
      url.searchParams.delete("tab");
      history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    }
  } catch (e) {}

  var hiddenAt = 0;
  var errandAt = 0;

  /* Installed app, Android app (TWA) or a phone/tablet browser — where "coming back" means
   * "opening the app". In a desktop browser tab only the long break applies. */
  function appLike() {
    try {
      if (navigator.standalone) return true;
      if (/^android-app:/.test(document.referrer || "")) return true;
      var modes = ["standalone", "fullscreen", "minimal-ui", "window-controls-overlay", "tabbed"];
      for (var i = 0; i < modes.length; i++) {
        if (window.matchMedia("(display-mode: " + modes[i] + ")").matches) return true;
      }
      return window.matchMedia("(pointer: coarse)").matches;
    } catch (e) {
      return false;
    }
  }

  /* Something is open or half-done: leave the screen alone. */
  function busy() {
    try {
      var state = history.state || {};
      if (state.modal || state.mhsSheet) return true;
      if (document.querySelector("dialog[open], [aria-modal='true'], .mhs-ftue-intro, .mhs-coach")) return true;
      var el = document.activeElement;
      if (!el) return false;
      if (el.isContentEditable) return true;
      var typing = el.tagName === "TEXTAREA" ||
        (el.tagName === "INPUT" && !/^(checkbox|radio|range|button|submit|reset|file|color|image|hidden)$/i.test(el.type || ""));
      return typing && String(el.value || "").trim() !== "";
    } catch (e) {
      return false;
    }
  }

  function goHome() {
    var app = window.MHSApp;
    if (!app || typeof app.nav !== "function" || !app.tab || app.tab === HOME) return false;
    app.nav(HOME);
    return true;
  }

  function left() {
    if (!hiddenAt) hiddenAt = Date.now();
  }

  function returned() {
    if (!hiddenAt) return;
    var away = Date.now() - hiddenAt;
    var errand = errandAt && hiddenAt - errandAt < ERRAND_START_MS && away < ERRAND_MS;
    hiddenAt = 0;
    errandAt = 0;
    var app = window.MHSApp;
    if (!app || !app.tab || app.tab === HOME || errand) return;
    var limit = app.tab === "settings" && appLike() ? AWAY_SETTINGS_MS : AWAY_OTHER_MS;
    if (away < limit || busy()) return;
    goHome();
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) left(); else returned();
  });
  window.addEventListener("pagehide", left);
  window.addEventListener("pageshow", function (e) {
    if (e.persisted) returned();
  });

  /* Trips the app starts itself: the person is expected back on the same screen. */
  function errand() {
    errandAt = Date.now();
  }
  document.addEventListener("click", function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest("input[type=file], a[target=_blank], a[href^='mailto:'], a[href^='tel:'], a[href^='sms:']")) errand();
  }, true);
  /* File inputs that are clicked from code never reach the document; catch them here. */
  try {
    var inputClick = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () {
      if (this.type === "file") errand();
      return inputClick.apply(this, arguments);
    };
  } catch (e) {}
  ["open", "showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker"].forEach(function (name) {
    try {
      var original = window[name];
      if (typeof original !== "function") return;
      window[name] = function () {
        errand();
        return original.apply(window, arguments);
      };
    } catch (e) {}
  });
  try {
    if (typeof navigator.share === "function") {
      var share = navigator.share;
      navigator.share = function () {
        errand();
        return share.apply(navigator, arguments);
      };
    }
  } catch (e) {}

  window.MHSHomeFirst = { home: goHome, busy: busy, returned: returned, left: left };
})();
