(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var config = window.GIVEAWAY_CONFIG || {};
  var card = $("card"), button = $("submit"), parcel = $("parcel"), lid = $("lid"), result = $("result");
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var busy = false;

  // What to say, and which field to say it under, for each answer from the database
  var PROBLEMS = {
    invalid_name: ["name", "Enter your name, up to 80 characters."],
    invalid_email: ["email", "That email doesn’t look right. Check it and try again."],
    wrong_post: ["link", "That link doesn’t match a giveaway post. Copy the link from the post and paste it here."],
    share_link: ["link", "We can’t read this kind of share link. Open the post in your browser, then copy the address from the top."],
    already_entered: ["email", "This email is already in the giveaway. Each email can enter once."],
    closed: ["form", "Entries for this giveaway have closed."],
    offline: ["form", "We couldn’t connect. Check your internet and try again."],
    setup: ["form", "This giveaway isn’t open yet. Please come back soon."]
  };

  /* ---------- Form ---------- */

  function clearError(field) {
    $(field + "-error").hidden = true;
    if ($(field) && field !== "form") $(field).removeAttribute("aria-invalid");
  }

  function showProblem(status, moveFocus) {
    var problem = PROBLEMS[status] || PROBLEMS.offline;
    var field = problem[0], note = $(field + "-error");
    note.textContent = problem[1];
    note.hidden = false;
    if (field !== "form") {
      $(field).setAttribute("aria-invalid", "true");
      if (moveFocus) $(field).focus();
    }
  }

  ["name", "email", "link"].forEach(function (field) {
    $(field).addEventListener("input", function () { clearError(field); clearError("form"); });
  });

  function setBusy(on) {
    busy = on;
    button.textContent = on ? "Checking your card…" : "Enter Giveaway";
    button.setAttribute("aria-disabled", String(on));
    ["name", "email", "link"].forEach(function (f) { $(f).readOnly = on; });
  }

  async function sendEntry(name, email, link) {
    var url = (config.supabaseUrl || "").trim(), key = (config.supabaseKey || "").trim();
    if (!/^https?:\/\//.test(url) || !key || /^PASTE_/.test(key)) {
      console.error("config.js still needs your Supabase project URL and publishable key.");
      return { status: "setup" };
    }
    if (/^sb_secret_/.test(key)) {
      console.error("config.js contains a SECRET key. Use the publishable key and delete that secret key in Supabase.");
      return { status: "setup" };
    }
    var timer = new AbortController();
    var timeout = setTimeout(function () { timer.abort(); }, 20000);
    try {
      var response = await fetch(url.replace(/\/+$/, "").replace(/\/rest\/v1$/, "") + "/rest/v1/rpc/enter_giveaway", {
        method: "POST",
        headers: { "Content-Type": "application/json", "apikey": key },
        body: JSON.stringify({ p_name: name, p_email: email, p_link: link }),
        signal: timer.signal
      });
      if (!response.ok) {
        console.error("Supabase replied with", response.status, await response.text());
        return { status: "offline" };
      }
      return await response.json();
    } catch (e) {
      return { status: "offline" };
    } finally {
      clearTimeout(timeout);
    }
  }

  card.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (busy) return;
    ["name", "email", "link", "form"].forEach(clearError);

    var name = $("name").value.trim(), email = $("email").value.trim(), link = $("link").value.trim();
    var wrong = [];
    if (!name) wrong.push("invalid_name");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) wrong.push("invalid_email");
    if (/instagram\.com\/share\//i.test(link)) wrong.push("share_link");
    else if (!link) wrong.push("wrong_post");
    if (wrong.length) {
      wrong.forEach(function (status, i) { showProblem(status, i === 0); });
      return;
    }

    setBusy(true);
    var answer = await sendEntry(name, email, link);
    if (!answer || answer.status !== "entered") {
      setBusy(false);
      showProblem(answer && answer.status, true);
      return;
    }
    try {
      if (!calm && card.animate) await playGift(name);
    } catch (e) {
      console.error(e); // the entry is saved, so never let the show block the message
    }
    finish();
  });

  function finish() {
    var letter = parcel.querySelector(".letter");
    if (letter) letter.remove();
    card.hidden = true;
    lid.classList.add("is-on");
    document.documentElement.classList.add("is-done");
    result.hidden = false;
    if (!calm && result.animate) {
      result.animate([{ opacity: 0, transform: "translateY(50px) scale(.92)" }, { opacity: 1, transform: "none" }],
        { duration: 650, easing: "cubic-bezier(.2,.9,.3,1.15)" });
      burst();
    }
    // Close up the space the card left, so message and box sit together
    var from = parcel.offsetHeight;
    parcel.style.height = "";
    var to = parcel.offsetHeight;
    if (!calm && parcel.animate && from > to) {
      parcel.animate([{ height: from + "px" }, { height: to + "px" }], { duration: 600, easing: "ease-in-out" });
    }
    // The instructions are no longer needed
    var intro = document.querySelector(".intro p"), tall = intro.offsetHeight;
    intro.hidden = true;
    if (!calm && intro.animate) {
      intro.hidden = false;
      intro.animate([{ height: tall + "px", opacity: 1 }, { height: 0, marginTop: 0, opacity: 0 }],
        { duration: 600, easing: "ease-in-out" }).finished.then(function () { intro.hidden = true; });
    }
    $("done").focus({ preventScroll: true });
    result.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "nearest" });
  }

  /* ---------- Fold, drop, close, shake ---------- */

  function run(el, frames, options) {
    options.fill = "forwards";
    return el.animate(frames, options).finished;
  }

  // A paper copy of the card, cut into three panels so that it can really fold
  function makeLetter(name) {
    var height = card.offsetHeight, third = height / 3;
    var letter = document.createElement("div"), body = document.createElement("div");
    letter.className = "letter";
    letter.style.height = height + "px";
    letter.setAttribute("aria-hidden", "true");
    letter.inert = true;
    body.className = "letter-body";
    letter.appendChild(body);

    var panels = [0, 1, 2].map(function (i) {
      var panel = document.createElement("div"), front = document.createElement("div"), back = document.createElement("div");
      panel.className = "panel";
      panel.style.top = i * third + "px";
      panel.style.height = third + 0.5 + "px";
      front.className = "face";
      back.className = "face face-back";

      var copy = document.createElement("div");
      copy.className = "card";
      copy.style.top = -i * third + "px";
      copy.style.height = height + "px";
      Array.prototype.forEach.call(card.children, function (child) { copy.appendChild(child.cloneNode(true)); });
      copy.querySelectorAll("input").forEach(function (input) { input.value = $(input.id).value; });
      copy.querySelectorAll("[id], [name], [for]").forEach(function (el) {
        ["id", "name", "for"].forEach(function (a) { el.removeAttribute(a); });
      });
      front.appendChild(copy);

      if (i === 0) {
        var from = document.createElement("span");
        from.textContent = "From " + name.split(" ")[0];
        back.appendChild(from);
      }
      panel.appendChild(front);
      panel.appendChild(back);
      body.appendChild(panel);
      return panel;
    });
    panels[0].style.transformOrigin = "50% 100%";
    panels[2].style.transformOrigin = "50% 0";
    return { el: letter, body: body, panels: panels, height: height };
  }

  async function playGift(name) {
    document.activeElement && document.activeElement.blur();
    parcel.style.height = parcel.offsetHeight + "px";
    button.textContent = "Enter Giveaway";
    button.removeAttribute("aria-disabled");
    var letter = makeLetter(name);
    parcel.appendChild(letter.el);
    card.hidden = true;
    parcel.scrollIntoView({ behavior: "smooth", block: "end" });

    // Lift the card clear of the box, then fold the bottom up and the top down
    await run(letter.el, [{ transform: "none" }, { transform: "translateY(-20px)" }], { duration: 350, easing: "ease-out" });
    await run(letter.panels[2], [{ transform: "rotateX(0deg)" }, { transform: "translateZ(1px) rotateX(180deg)" }], { duration: 620, easing: "ease-in-out" });
    await run(letter.panels[0], [{ transform: "rotateX(0deg)" }, { transform: "translateZ(2px) rotateX(-180deg)" }], { duration: 620, easing: "ease-in-out" });

    // Up in a little arc, then down behind the front of the box
    var boxHeight = parcel.querySelector(".box-front").offsetHeight;
    var down = parcel.offsetHeight - boxHeight / 2 - letter.height / 2 + 8;
    var size = Math.min(0.8, (boxHeight - 24) / (letter.height / 3));
    await run(letter.el, [
      { transform: "translateY(-20px)", easing: "ease-out" },
      { transform: "translateY(-54px) rotate(-5deg) scale(" + (size + 0.08) + ")", offset: 0.4, easing: "ease-in" },
      { transform: "translateY(" + down + "px) rotate(2deg) scale(" + size + ")" }
    ], { duration: 1050 });
    letter.el.remove();

    lid.classList.add("is-on");
    await run(lid, [
      { transform: "translate(70px, -300px) rotate(16deg)", opacity: 0, easing: "ease-in" },
      { transform: "translate(30px, -190px) rotate(10deg)", opacity: 1, offset: 0.3, easing: "ease-in" },
      { transform: "translate(0, 0) rotate(0deg)", offset: 0.75, easing: "ease-out" },
      { transform: "translate(0, -9px) rotate(-1deg)", offset: 0.87, easing: "ease-in" },
      { transform: "none", opacity: 1 }
    ], { duration: 720 });

    if (navigator.vibrate) navigator.vibrate([70, 50, 70, 50, 90, 50, 90, 50, 110]);
    var shake = [{ transform: "none" }];
    for (var i = 0; i < 14; i++) {
      var side = i % 2 ? 1 : -1, power = Math.sin((i + 1.5) / 15.5 * Math.PI) * 0.6 + 0.4;
      shake.push({ transform: "translate(" + side * 15 * power + "px," + -(i % 4 < 2 ? 30 : 8) * power + "px) rotate(" + side * 8 * power + "deg)" });
    }
    shake.push({ transform: "none" });
    await run(parcel, shake, { duration: 1900, easing: "linear" });
    parcel.getAnimations().forEach(function (a) { a.cancel(); });
  }

  // Stars and streamers pop out from under the lid
  function burst() {
    lid.animate([
      { transform: "none" },
      { transform: "translateY(-34px) rotate(-5deg)", offset: 0.35, easing: "ease-in" },
      { transform: "none" }
    ], { duration: 520, easing: "ease-out" });

    var colours = ["#ffc94a", "#ffc9d2", "#e0394a", "#ffffff"];
    for (var i = 0; i < 46; i++) {
      var bit = document.createElement("div");
      var star = i % 2 === 0, size = 10 + Math.random() * 14;
      bit.className = "bit";
      bit.style.width = size + "px";
      bit.style.height = (star ? size : 5) + "px";
      bit.style.background = colours[i % 4];
      if (star) bit.style.clipPath = "polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)";
      parcel.appendChild(bit);
      var x = (Math.random() - 0.5) * 460, up = -(160 + Math.random() * 330), turn = (Math.random() - 0.5) * 900;
      bit.animate([
        { transform: "translate(-50%, 0)", opacity: 1, easing: "cubic-bezier(.1,.7,.4,1)" },
        { transform: "translate(" + x * 0.8 + "px," + up + "px) rotate(" + turn * 0.6 + "deg)", opacity: 1, offset: 0.4, easing: "ease-in" },
        { transform: "translate(" + x + "px," + (up + 380) + "px) rotate(" + turn + "deg)", opacity: 0 }
      ], { duration: 1700 + Math.random() * 1100, fill: "forwards" }).finished.then(function (el) { el.remove(); }.bind(null, bit));
    }
  }
})();
