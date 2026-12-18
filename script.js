(() => {
  "use strict";

  const TABLE = "christmas_contributions";
  const ORNAMENTS = {
    "Bauble": { symbol: "", className: "bauble" },
    "Snowflake": { symbol: "❄", className: "snowflake" },
    "Bell": { symbol: "♟", className: "bell" },
    "Candy Cane": { symbol: "♡", className: "candy" }
  };
  const POSITIONS = [
    [50, 10], [36, 20], [64, 20], [25, 31], [48, 30], [73, 32],
    [17, 43], [37, 43], [59, 43], [82, 45], [29, 55], [49, 55],
    [70, 56], [12, 68], [38, 68], [61, 69], [87, 69], [25, 80],
    [49, 81], [75, 81], [39, 91], [62, 91]
  ];

  const $ = (id) => document.getElementById(id);
  const form = $("wishForm");
  const nameInput = $("visitorName");
  const wishInput = $("visitorWish");
  const wishCounter = $("wishCounter");
  const message = $("formMessage");
  const submitButton = $("submitButton");
  const ornamentLayer = $("ornamentLayer");
  const wishesGrid = $("wishesGrid");
  const emptyState = $("emptyState");
  const modal = $("wishModal");

  let selectedOrnament = "Bauble";
  let selectedColor = "#e45d65";
  let contributions = [];
  let supabaseClient = null;
  let realtimeChannel = null;
  let colorColumnMissing = false;

  function setMessage(text, type) {
    message.textContent = text;
    message.className = "form-message" + (type ? " " + type : "");
  }

  function initializeSupabase() {
    const config = window.SUPABASE_CONFIG || {};
    const url = (config.url || "").trim();
    const key = (config.publishableKey || "").trim();

    if (!url || !key || url.includes("PASTE_") || key.includes("PASTE_")) {
      setMessage("Connect your Supabase project in config.js to publish wishes.", "error");
      submitButton.disabled = true;
      return false;
    }
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      setMessage("The Supabase library could not load. Check your internet connection and refresh.", "error");
      submitButton.disabled = true;
      return false;
    }

    try {
      supabaseClient = window.supabase.createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      return true;
    } catch (error) {
      console.error("Supabase initialization error:", error);
      setMessage("Supabase settings look incorrect. Please check config.js.", "error");
      submitButton.disabled = true;
      return false;
    }
  }

  function chooseOrnament(button) {
    selectedOrnament = button.dataset.ornament;
    document.querySelectorAll(".ornament-choice").forEach((item) => {
      const active = item === button;
      item.classList.toggle("selected", active);
      item.setAttribute("aria-pressed", String(active));
    });
  }

  function chooseColor(button) {
    selectedColor = button.dataset.color;
    document.querySelectorAll(".color-choice").forEach((item) => {
      const active = item === button;
      item.classList.toggle("selected", active);
      item.setAttribute("aria-pressed", String(active));
    });
  }

  function ornamentSymbol(type) {
    if (type === "Snowflake") return "❄";
    if (type === "Bell") return "♟";
    if (type === "Candy Cane") return "♡";
    return "";
  }

  function dateLabel(value) {
    if (!value) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function safeText(element, value) {
    element.textContent = value == null ? "" : String(value);
  }

  function openWish(item) {
    const color = item.color || "#c85c62";
    const symbol = ornamentSymbol(item.ornament);
    $("modalOrnament").textContent = symbol || "✦";
    $("modalOrnament").style.background = color;
    safeText($("modalTitle"), item.name + "'s wish");
    safeText($("modalWish"), "“" + item.wish + "”");
    safeText($("modalDate"), dateLabel(item.created_at));
    modal.classList.add("open");
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
  }

  function closeWish() {
    modal.classList.remove("open");
    modal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  function renderTree(items) {
    ornamentLayer.replaceChildren();
    items.slice(0, POSITIONS.length).forEach((item, index) => {
      const position = POSITIONS[index];
      const ornament = document.createElement("button");
      const type = ORNAMENTS[item.ornament] ? item.ornament : "Bauble";
      ornament.type = "button";
      ornament.className = "tree-ornament " + ORNAMENTS[type].className;
      ornament.style.left = position[0] + "%";
      ornament.style.top = position[1] + "%";
      if (type === "Bauble") ornament.style.background = item.color || "#e45d65";
      ornament.textContent = ornamentSymbol(type);
      ornament.setAttribute("aria-label", "Read " + item.name + "'s Christmas wish");
      ornament.title = "A wish from " + item.name;
      ornament.addEventListener("click", () => openWish(item));
      ornamentLayer.appendChild(ornament);
    });
    $("ornamentCount").textContent = String(items.length);
  }

  function renderCards(items) {
    wishesGrid.replaceChildren();
    if (!items.length) {
      wishesGrid.appendChild(emptyState);
      return;
    }
    items.slice(0, 30).forEach((item) => {
      const card = document.createElement("article");
      card.className = "wish-card";
      const top = document.createElement("div");
      top.className = "wish-card-top";
      const icon = document.createElement("span");
      icon.className = "mini-ornament";
      icon.style.background = item.color || "#c85c62";
      icon.textContent = ornamentSymbol(item.ornament) || "✦";
      const identity = document.createElement("div");
      const author = document.createElement("div");
      author.className = "wish-author";
      safeText(author, item.name);
      const kind = document.createElement("div");
      kind.className = "wish-kind";
      safeText(kind, item.ornament || "Bauble");
      identity.append(author, kind);
      top.append(icon, identity);
      const wish = document.createElement("p");
      safeText(wish, "“" + item.wish + "”");
      const date = document.createElement("small");
      date.className = "wish-time";
      safeText(date, dateLabel(item.created_at));
      card.append(top, wish, date);
      card.addEventListener("click", () => openWish(item));
      card.tabIndex = 0;
      card.setAttribute("role", "button");
      card.setAttribute("aria-label", "Read wish from " + item.name);
      card.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          openWish(item);
        }
      });
      wishesGrid.appendChild(card);
    });
  }

  function render() {
    renderTree(contributions);
    renderCards(contributions);
  }

  async function fetchContributionsWithFallback() {
    // First try the full query including the color column.
    let result = await supabaseClient
      .from(TABLE)
      .select("id, name, wish, ornament, color, created_at")
      .order("created_at", { ascending: false })
      .limit(200);

    if (result.error && (result.error.code === "42703" || /column.*color/i.test(result.error.message || ""))) {
      // The color column has not been added yet. Fall back to a safe query so
      // existing contributions still display. New submissions will be blocked
      // until the color column exists (see README).
      colorColumnMissing = true;
      result = await supabaseClient
        .from(TABLE)
        .select("id, name, wish, ornament, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
    } else if (!result.error) {
      colorColumnMissing = false;
    }

    return result;
  }

  async function loadContributions(showError = true) {
    if (!supabaseClient) return;

    let result;
    try {
      result = await fetchContributionsWithFallback();
    } catch (networkError) {
      console.error("Network error while loading contributions:", networkError);
      if (showError) setMessage("Network error while loading wishes. Check your connection and refresh.", "error");
      return;
    }

    const { data, error } = result;
    if (error) {
      console.error("Could not load contributions:", error);
      if (showError) setMessage("We couldn't load the wishes. Please refresh and try again.", "error");
      return;
    }

    contributions = (data || []).map((item) => ({
      ...item,
      color: item.color || "#e45d65"
    }));
    render();
  }

  function subscribeToRealtime() {
    if (!supabaseClient || typeof supabaseClient.channel !== "function") return;
    try {
      realtimeChannel = supabaseClient
        .channel("christmas_contributions_rt")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: TABLE },
          (payload) => {
            const item = payload.new;
            if (!item || !item.id) return;
            if (contributions.some((c) => c.id === item.id)) return;
            contributions = [{
              ...item,
              color: item.color || "#e45d65"
            }, ...contributions].slice(0, 200);
            render();
          }
        )
        .subscribe((status) => {
          // Silently ignore errors; polling below is the safety net.
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.warn("Realtime channel status:", status);
          }
        });
    } catch (error) {
      console.warn("Realtime subscription unavailable:", error);
    }
  }

  async function submitWish(event) {
    event.preventDefault();
    if (!supabaseClient) {
      setMessage("Supabase is not connected yet. Check config.js.", "error");
      return;
    }

    const name = nameInput.value.trim();
    const wish = wishInput.value.trim();
    if (name.length < 1 || name.length > 40) {
      setMessage("Please enter a name between 1 and 40 characters.", "error");
      nameInput.focus();
      return;
    }
    if (wish.length < 1 || wish.length > 500) {
      setMessage("Please write a wish between 1 and 500 characters.", "error");
      wishInput.focus();
      return;
    }
    if (!Object.prototype.hasOwnProperty.call(ORNAMENTS, selectedOrnament)) {
      setMessage("Please choose an ornament.", "error");
      return;
    }

    submitButton.disabled = true;
    submitButton.querySelector("span").textContent = "Adding your wish...";
    setMessage("", "");

    let insertResult;
    try {
      insertResult = await supabaseClient.from(TABLE).insert([{
        name,
        wish,
        ornament: selectedOrnament,
        color: selectedColor
      }]);
    } catch (networkError) {
      console.error("Network error while submitting:", networkError);
      submitButton.disabled = false;
      submitButton.querySelector("span").textContent = "Add to the tree";
      setMessage("Network error. Check your connection and try again.", "error");
      return;
    }

    submitButton.disabled = false;
    submitButton.querySelector("span").textContent = "Add to the tree";

    const { error } = insertResult;
    if (error) {
      console.error("Could not save contribution:", error);
      if (error.code === "42703" || /column.*color/i.test(error.message || "")) {
        setMessage("The database is missing the color column. Run the SQL update from the README in Supabase, then try again.", "error");
      } else if (error.code === "42501" || /permission|policy|row-level/i.test(error.message || "")) {
        setMessage("Supabase blocked the submission. Please check your INSERT RLS policy and anon permissions.", "error");
      } else if (error.code === "23514" || /check constraint/i.test(error.message || "")) {
        setMessage("That ornament or color isn't allowed by the database. Please pick another.", "error");
      } else {
        setMessage("Your wish couldn't be saved. Please try again in a moment.", "error");
      }
      return;
    }

    form.reset();
    wishCounter.textContent = "0 / 500";
    selectedOrnament = "Bauble";
    document.querySelectorAll(".ornament-choice").forEach((button) => {
      const active = button.dataset.ornament === selectedOrnament;
      button.classList.toggle("selected", active);
      button.setAttribute("aria-pressed", String(active));
    });
    setMessage("Your wish is on the tree. Merry Christmas! ✨", "success");
    // Reload immediately so the new wish shows even if realtime is disabled.
    await loadContributions(false);
    window.setTimeout(() => setMessage("", ""), 6500);
  }

  function createSnow() {
    const layer = $("snowLayer");
    const count = window.matchMedia("(max-width: 600px)").matches ? 24 : 42;
    for (let i = 0; i < count; i++) {
      const flake = document.createElement("span");
      flake.className = "snowflake";
      flake.textContent = Math.random() > .5 ? "•" : "✧";
      flake.style.left = Math.random() * 100 + "%";
      flake.style.animationDuration = (12 + Math.random() * 19) + "s";
      flake.style.animationDelay = (-Math.random() * 25) + "s";
      flake.style.setProperty("--drift", (Math.random() * 100 - 50) + "px");
      flake.style.opacity = String(.18 + Math.random() * .48);
      flake.style.fontSize = (4 + Math.random() * 7) + "px";
      layer.appendChild(flake);
    }
  }

  document.querySelectorAll(".ornament-choice").forEach((button) => {
    button.addEventListener("click", () => chooseOrnament(button));
  });
  document.querySelectorAll(".color-choice").forEach((button) => {
    button.addEventListener("click", () => chooseColor(button));
  });
  wishInput.addEventListener("input", () => {
    wishCounter.textContent = wishInput.value.length + " / 500";
  });
  form.addEventListener("submit", submitWish);
  document.querySelectorAll("[data-close-modal]").forEach((element) => element.addEventListener("click", closeWish));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeWish();
  });

  createSnow();
  if (initializeSupabase()) {
    loadContributions();
    subscribeToRealtime();
    // Safety-net polling: new wishes appear even if Realtime is not enabled
    // on the table. 30 seconds keeps the page fresh without hammering the DB.
    window.setInterval(() => loadContributions(false), 30000);
    if (colorColumnMissing) {
      setMessage("Heads up: the color column is missing. Run the SQL update from the README so ornament colors are saved.", "error");
    }
  }
})();
