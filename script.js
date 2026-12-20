(() => {
  "use strict";

  /* ---------------------------------------------------------------- *
   * Constants
   * ---------------------------------------------------------------- */

  const TABLE = "christmas_contributions";
  const POLL_INTERVAL = 15000;

  const ORNAMENTS = {
    "Bauble":     { symbol: "",  className: "bauble" },
    "Snowflake":  { symbol: "❄", className: "snowflake" },
    "Bell":       { symbol: "♟", className: "bell" },
    "Candy Cane": { symbol: "♡", className: "candy" }
  };

  const POSITIONS = [
    [50, 10], [36, 20], [64, 20], [25, 31], [48, 30], [73, 32],
    [17, 43], [37, 43], [59, 43], [82, 45], [29, 55], [49, 55],
    [70, 56], [12, 68], [38, 68], [61, 69], [87, 69], [25, 80],
    [49, 81], [75, 81], [39, 91], [62, 91]
  ];

  const DEFAULT_COLOR = "#e45d65";

  /* ---------------------------------------------------------------- *
   * DOM references
   * ---------------------------------------------------------------- */

  const $ = (id) => document.getElementById(id);

  const form          = $("wishForm");
  const nameInput     = $("visitorName");
  const wishInput     = $("visitorWish");
  const wishCounter   = $("wishCounter");
  const message       = $("formMessage");
  const submitButton  = $("submitButton");
  const ornamentLayer = $("ornamentLayer");
  const wishesGrid    = $("wishesGrid");
  const emptyState    = $("emptyState");
  const modal         = $("wishModal");

  /* ---------------------------------------------------------------- *
   * State
   * ---------------------------------------------------------------- */

  let selectedOrnament = "Bauble";
  let selectedColor = DEFAULT_COLOR;
  let contributions = [];
  let supabaseClient = null;
  let realtimeChannel = null;
  // null = unknown; true/false confirmed after the first query.
  let colorColumnAvailable = null;

  /* ---------------------------------------------------------------- *
   * Small helpers
   * ---------------------------------------------------------------- */

  function setMessage(text, type) {
    message.textContent = text;
    message.className = "form-message" + (type ? " " + type : "");
  }

  function clearMessageAfter(ms) {
    window.setTimeout(() => setMessage("", ""), ms);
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
    return date.toLocaleDateString(undefined, {
      year: "numeric", month: "short", day: "numeric"
    });
  }

  function safeText(element, value) {
    element.textContent = value == null ? "" : String(value);
  }

  /* ---------------------------------------------------------------- *
   * Supabase init
   * ---------------------------------------------------------------- */

  function initializeSupabase() {
    const config = window.SUPABASE_CONFIG || {};
    const url = (config.url || "").trim();
    const key = (config.publishableKey || "").trim();

    if (!url || !key || url.includes("PASTE_") || key.includes("PASTE_")) {
      setMessage("Connect your Supabase project in config.js to publish wishes.", "error");
      if (submitButton) submitButton.disabled = true;
      return false;
    }
    if (!window.supabase || typeof window.supabase.createClient !== "function") {
      setMessage("The Supabase library could not load. Check your internet connection and refresh.", "error");
      if (submitButton) submitButton.disabled = true;
      return false;
    }

    try {
      supabaseClient = window.supabase.createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      return true;
    } catch (error) {
      console.error("Supabase initialization error:", error);
      setMessage("Supabase settings look incorrect. Please check config.js.", "error");
      if (submitButton) submitButton.disabled = true;
      return false;
    }
  }

  /* ---------------------------------------------------------------- *
   * Error classification
   * ---------------------------------------------------------------- */

  // A missing `color` column surfaces two ways:
  //   SELECT: PostgreSQL 42703  "column christmas_contributions.color does not exist"
  //   INSERT: PostgREST PGRST204 "Could not find the 'color' column ..."
  // Word order differs, so check for "color" anywhere plus one of the codes.
  function isMissingColorError(error) {
    if (!error) return false;
    const code = error.code || "";
    const text = [error.message, error.details, error.hint].filter(Boolean).join(" ");
    if (!/color/i.test(text)) return false;
    if (code === "42703" || code === "PGRST204") return true;
    return /column|schema cache|does not exist/i.test(text);
  }

  function describeSubmitError(error) {
    const code = (error && error.code) || "";
    const msg  = ((error && error.message) || "") + " " + ((error && error.details) || "");

    if (code === "42501" || /row-level security|permission denied|violates row-level/i.test(msg)) {
      return "Supabase blocked the submission. Check that the anon role has INSERT permission and a matching INSERT policy on christmas_contributions.";
    }
    if (code === "23514" || /check constraint/i.test(msg)) {
      return "The database rejected that ornament (check constraint). Please pick another and try again.";
    }
    if (code === "23502" || /null value in column/i.test(msg)) {
      return "A required database column wasn't filled in. Check that id and created_at have defaults.";
    }
    if (code === "42P01" || code === "PGRST205" || /relation .* does not exist|could not find the table/i.test(msg)) {
      return "The christmas_contributions table isn't reachable. Confirm the public schema is exposed under Project Settings → API → Exposed schemas.";
    }
    if (code === "PGRST204") {
      return "The database rejected a column the website tried to save. Details are in the browser console.";
    }
    if (code === "429" || /rate limit/i.test(msg)) {
      return "Too many requests right now. Please wait a moment and try again.";
    }
    if (code === "PGRST301" || code === "PGRST303" || /invalid api key|jwt/i.test(msg)) {
      return "Supabase rejected the connection key. Check config.js uses your project's publishable key.";
    }
    return "Your wish couldn't be saved. Please try again in a moment.";
  }

  /* ---------------------------------------------------------------- *
   * Rendering
   * ---------------------------------------------------------------- */

  function openWish(item) {
    const color = item.color || DEFAULT_COLOR;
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
      ornament.style.top  = position[1] + "%";
      if (type === "Bauble") ornament.style.background = item.color || DEFAULT_COLOR;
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
      icon.style.background = item.color || DEFAULT_COLOR;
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

  /* ---------------------------------------------------------------- *
   * Reads
   * ---------------------------------------------------------------- */

  async function fetchContributions() {
    let result = await supabaseClient
      .from(TABLE)
      .select("id, name, wish, ornament, color, created_at")
      .order("created_at", { ascending: false })
      .limit(200);

    if (result.error && isMissingColorError(result.error)) {
      colorColumnAvailable = false;
      result = await supabaseClient
        .from(TABLE)
        .select("id, name, wish, ornament, created_at")
        .order("created_at", { ascending: false })
        .limit(200);
    } else if (!result.error) {
      colorColumnAvailable = true;
    }

    return result;
  }

  async function loadContributions(showError) {
    if (!supabaseClient) return;

    let result;
    try {
      result = await fetchContributions();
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
      color: item.color || DEFAULT_COLOR
    }));
    render();
  }

  /* ---------------------------------------------------------------- *
   * Realtime (optional; polling below is the safety net)
   * ---------------------------------------------------------------- */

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
              color: item.color || DEFAULT_COLOR
            }, ...contributions].slice(0, 200);
            render();
          }
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.warn("Realtime channel status:", status);
          }
        });
    } catch (error) {
      console.warn("Realtime subscription unavailable:", error);
    }
  }

  /* ---------------------------------------------------------------- *
   * Insert with graceful color fallback
   * ---------------------------------------------------------------- */

  async function insertContribution({ name, wish, ornament, color }) {
    const fullPayload  = { name, wish, ornament, color };
    const plainPayload = { name, wish, ornament };

    // If we already know the color column is missing, go straight to
    // the color-free payload so we don't waste a request.
    if (colorColumnAvailable === false) {
      const { error } = await supabaseClient.from(TABLE).insert([plainPayload]);
      return { error, savedWithoutColor: !error };
    }

    const first = await supabaseClient.from(TABLE).insert([fullPayload]);
    if (!first.error) {
      colorColumnAvailable = true;
      return { error: null, savedWithoutColor: false };
    }

    if (isMissingColorError(first.error)) {
      console.warn(
        "The 'color' column is missing from public.christmas_contributions. " +
        "Saving this wish without a color. Add the column with the SQL in the README " +
        "if you want chosen colors to persist."
      );
      colorColumnAvailable = false;
      const retry = await supabaseClient.from(TABLE).insert([plainPayload]);
      return { error: retry.error, savedWithoutColor: !retry.error };
    }

    return { error: first.error, savedWithoutColor: false };
  }

  /* ---------------------------------------------------------------- *
   * Submit
   * ---------------------------------------------------------------- */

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

    let result;
    try {
      result = await insertContribution({
        name, wish,
        ornament: selectedOrnament,
        color: selectedColor
      });
    } catch (networkError) {
      console.error("Network error while submitting:", networkError);
      submitButton.disabled = false;
      submitButton.querySelector("span").textContent = "Add to the tree";
      setMessage("Network error. Check your connection and try again.", "error");
      return;
    }

    submitButton.disabled = false;
    submitButton.querySelector("span").textContent = "Add to the tree";

    if (result.error) {
      console.error("Could not save contribution:", result.error);
      console.error("Error details:", JSON.stringify({
        code: result.error.code,
        message: result.error.message,
        details: result.error.details,
        hint: result.error.hint
      }));
      setMessage(describeSubmitError(result.error), "error");
      return;
    }

    form.reset();
    wishCounter.textContent = "0 / 500";
    selectedOrnament = "Bauble";
    selectedColor = DEFAULT_COLOR;
    document.querySelectorAll(".ornament-choice").forEach((button) => {
      const active = button.dataset.ornament === selectedOrnament;
      button.classList.toggle("selected", active);
      button.setAttribute("aria-pressed", String(active));
    });
    document.querySelectorAll(".color-choice").forEach((button) => {
      const active = button.dataset.color === selectedColor;
      button.classList.toggle("selected", active);
      button.setAttribute("aria-pressed", String(active));
    });

    if (result.savedWithoutColor) {
      setMessage("Your wish is on the tree! ✨ (Your ornament color wasn't saved because the database doesn't have a color column yet.)", "success");
      clearMessageAfter(9000);
    } else {
      setMessage("Your wish is on the tree. Merry Christmas! ✨", "success");
      clearMessageAfter(6500);
    }

    await loadContributions(false);
  }

  /* ---------------------------------------------------------------- *
   * Snow
   * ---------------------------------------------------------------- */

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

  /* ---------------------------------------------------------------- *
   * Wiring
   * ---------------------------------------------------------------- */

  document.querySelectorAll(".ornament-choice").forEach((button) => {
    button.addEventListener("click", () => {
      selectedOrnament = button.dataset.ornament;
      document.querySelectorAll(".ornament-choice").forEach((item) => {
        const active = item === button;
        item.classList.toggle("selected", active);
        item.setAttribute("aria-pressed", String(active));
      });
    });
  });

  document.querySelectorAll(".color-choice").forEach((button) => {
    button.addEventListener("click", () => {
      selectedColor = button.dataset.color;
      document.querySelectorAll(".color-choice").forEach((item) => {
        const active = item === button;
        item.classList.toggle("selected", active);
        item.setAttribute("aria-pressed", String(active));
      });
    });
  });

  wishInput.addEventListener("input", () => {
    wishCounter.textContent = wishInput.value.length + " / 500";
  });

  form.addEventListener("submit", submitWish);

  document.querySelectorAll("[data-close-modal]").forEach((el) =>
    el.addEventListener("click", closeWish)
  );

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeWish();
  });

  createSnow();

  if (initializeSupabase()) {
    (async () => {
      await loadContributions(true);
      if (colorColumnAvailable === false) {
        setMessage("Note: your database doesn't have a 'color' column yet. Wishes save and display fine — chosen colors just won't be remembered.", "success");
        window.setTimeout(() => {
          if (message.textContent.includes("color column")) setMessage("", "");
        }, 10000);
      }
    })();
    subscribeToRealtime();
    window.setInterval(() => loadContributions(false), POLL_INTERVAL);
  }
})();
