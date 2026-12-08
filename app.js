(() => {
  "use strict";

  const API_ROOT = "https://api.github.com";
  const PER_PAGE = 100;
  const MAX_PAGES = 5; // 500 repositories is a generous ceiling for one profile.
  const CACHE_TTL = 15 * 60 * 1000;
  const CACHE_PREFIX = "ght.cache.v1.";
  const USERNAME_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
  const DEFAULT_TITLE = "GitHub Timeline — The work behind the profile";

  const LANGUAGE_COLORS = {
    JavaScript: "#f1e05a",
    TypeScript: "#3178c6",
    Python: "#3572a5",
    HTML: "#e34c26",
    CSS: "#563d7c",
    SCSS: "#c6538c",
    Shell: "#89e051",
    Java: "#b07219",
    C: "#555555",
    "C++": "#f34b7d",
    "C#": "#178600",
    Go: "#00add8",
    Rust: "#dea584",
    Ruby: "#701516",
    PHP: "#4f5d95",
    Swift: "#f05138",
    Kotlin: "#a97bff",
    Dart: "#00b4ab",
    Vue: "#41b883",
    Svelte: "#ff3e00",
    "Jupyter Notebook": "#da5b0b",
    "Objective-C": "#438eff",
    Haskell: "#5e5086",
    Lua: "#000080",
    Perl: "#0298c3",
    Scala: "#c22d40",
    Elixir: "#6e4a7e",
    Clojure: "#db5855",
    Zig: "#ec915c",
    Nix: "#7e7eff",
    MDX: "#fcb32c",
    Astro: "#ff5a03",
    Solidity: "#aa6746",
    TeX: "#3d6117",
    R: "#198ce7",
    PowerShell: "#012456",
    Assembly: "#6e4c13",
    Makefile: "#427819",
    Dockerfile: "#384d54",
    Batchfile: "#c1f12e",
    "Vim Script": "#199f4b",
    OCaml: "#3be133",
    Erlang: "#b83998",
    "F#": "#b845fc",
    GDScript: "#355570",
    Verilog: "#b2b7f8",
    SystemVerilog: "#dae1c2",
    Prolog: "#74283c",
    Haxe: "#df7900",
    Julia: "#a270ba",
    Crystal: "#000100",
    Elm: "#60b5cc",
    "Common Lisp": "#3fb68b",
    Racket: "#3c5caa",
    CoffeeScript: "#244776",
    Less: "#1d365d",
    Stylus: "#ff6347",
    Handlebars: "#f7931e",
    Pug: "#a86454",
    EJS: "#a91e50"
  };

  const dateFormatter = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC"
  });
  const monthYearFormatter = new Intl.DateTimeFormat("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });
  const fullNumberFormatter = new Intl.NumberFormat("en-US");
  const compactNumberFormatter = new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  });

  const els = {
    form: document.getElementById("search-form"),
    input: document.getElementById("username"),
    inputVs: document.getElementById("username-vs"),
    suggestions: document.getElementById("suggestions"),
    compareField: document.getElementById("compare-field"),
    compareToggle: document.getElementById("compare-toggle"),
    submit: document.getElementById("generate-btn"),
    examples: document.getElementById("examples"),
    notice: document.getElementById("notice"),
    noticeTitle: document.getElementById("notice-title"),
    noticeBody: document.getElementById("notice-body"),
    noticeClose: document.getElementById("notice-close"),
    loading: document.getElementById("loading"),
    loadingLogin: document.getElementById("loading-login"),
    results: document.getElementById("results"),
    profile: document.getElementById("profile"),
    dashboard: document.getElementById("dashboard"),
    rail: document.getElementById("rail"),
    chartPanel: document.getElementById("chart-panel"),
    chartSub: document.getElementById("chart-sub"),
    chartLegend: document.getElementById("chart-legend"),
    yearChart: document.getElementById("year-chart"),
    chartHint: document.getElementById("chart-hint"),
    clearFilter: document.getElementById("clear-filter"),
    railNote: document.getElementById("rail-note"),
    record: document.getElementById("record"),
    recordCount: document.getElementById("record-count"),
    profileFilter: document.getElementById("profile-filter"),
    timeline: document.getElementById("timeline"),
    emptyRecord: document.getElementById("empty-record"),
    filterNote: document.getElementById("filter-note"),
    sort: document.querySelector(".sort"),
    live: document.getElementById("live-status"),
    toast: document.getElementById("toast"),
    lookup: document.getElementById("lookup")
  };

  const state = {
    view: "landing",
    compareOpen: false,
    profile: null,
    profileB: null,
    repos: [],
    reposA: [],
    reposB: [],
    years: [],
    yearFilter: null,
    profileFilter: "all",
    sort: "newest",
    truncated: false,
    truncatedA: false,
    truncatedB: false,
    busy: false,
    loadingToken: 0
  };

  let controller = null;
  let entranceTimer = null;
  let toastTimer = null;

  const suggestState = {
    targetInput: null,
    items: [],
    activeIndex: -1,
    timer: null,
    controller: null,
    cache: new Map()
  };

  const ESCAPES = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => ESCAPES[character]);
  }

  function plural(count, singular, pluralForm) {
    return Number(count) === 1 ? singular : pluralForm;
  }

  function formatCount(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return "0";
    return number >= 10000
      ? compactNumberFormatter.format(number)
      : fullNumberFormatter.format(number);
  }

  function toDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function formatDate(value) {
    const date = toDate(value);
    return date ? dateFormatter.format(date) : "Date unknown";
  }

  function formatMonthYear(value) {
    const date = toDate(value);
    return date ? monthYearFormatter.format(date) : "—";
  }

  function createdMs(repo) {
    const date = toDate(repo && repo.created_at);
    return date ? date.getTime() : 0;
  }

  function compareReposByDate(a, b, direction) {
    const aMs = createdMs(a);
    const bMs = createdMs(b);
    if (!aMs && !bMs) return 0;
    if (!aMs) return 1;
    if (!bMs) return -1;
    return direction === "asc" ? aMs - bMs : bMs - aMs;
  }

  function sortRepos(repositories) {
    const sorted = [...repositories];
    if (state.sort === "stars") {
      sorted.sort((a, b) => {
        const starsA = Number(a.stargazers_count) || 0;
        const starsB = Number(b.stargazers_count) || 0;
        return starsB - starsA || compareReposByDate(a, b, "desc");
      });
    } else {
      sorted.sort((a, b) =>
        compareReposByDate(a, b, state.sort === "oldest" ? "asc" : "desc")
      );
    }
    return sorted;
  }

  function parseLogin(raw) {
    let value = String(raw ?? "").trim();
    if (!value) return "";
    const urlMatch = value.match(
      /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#\s]+)(?:[/?#].*)?$/i
    );
    if (urlMatch) value = urlMatch[1];
    return value.replace(/^@+/, "");
  }

  function isValidLogin(login) {
    return USERNAME_RE.test(login);
  }

  function safeRepoUrl(repo) {
    const raw = typeof repo?.html_url === "string" ? repo.html_url : "";
    try {
      const parsed = new URL(raw);
      if (
        parsed.protocol === "https:" &&
        (parsed.hostname === "github.com" || parsed.hostname === "www.github.com")
      ) {
        return parsed.href;
      }
    } catch {
      /* Fall through to a constructed URL. */
    }
    const owner =
      repo?._ownerLogin ||
      (repo?._ownerSide === "b" ? state.profileB?.login : state.profile?.login);
    if (owner && repo?.name) {
      return `https://github.com/${encodeURIComponent(
        owner
      )}/${encodeURIComponent(repo.name)}`;
    }
    return "";
  }

  function normalizeWebsite(value) {
    const raw = String(value || "").trim();
    if (!raw) return null;
    const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const url = new URL(candidate);
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
      const label = url.hostname.replace(/^www\./i, "");
      return { href: url.href, label };
    } catch {
      return null;
    }
  }

  function languageColor(language) {
    return LANGUAGE_COLORS[language] || "#8a8270";
  }

  function setCompareOpen(open, options = {}) {
    state.compareOpen = Boolean(open);
    els.compareField.hidden = !state.compareOpen;
    els.compareToggle.setAttribute("aria-expanded", String(state.compareOpen));
    els.form.dataset.compare = state.compareOpen ? "true" : "false";
    const submitLabel = els.submit.querySelector(".btn-generate-label");
    if (submitLabel) {
      submitLabel.textContent = state.compareOpen ? "Compare" : "Generate";
    }
    if (!state.compareOpen && options.clearInput !== false) {
      els.inputVs.value = "";
      els.inputVs.removeAttribute("aria-invalid");
    }
    if (state.compareOpen && options.focus) {
      els.inputVs.focus();
    }
  }
  function setView(view) {
    state.view = view;
    document.body.dataset.view = view;
    els.loading.hidden = view !== "loading";
    els.results.hidden = view !== "results";
    if (view === "landing") {
      els.lookup.setAttribute("aria-labelledby", "lookup-title");
    } else {
      els.lookup.removeAttribute("aria-labelledby");
      els.lookup.setAttribute("aria-label", "Look up a GitHub profile");
    }
  }

  function setBusy(busy) {
    state.busy = busy;
    els.form.dataset.busy = busy ? "true" : "false";
    els.form.setAttribute("aria-busy", busy ? "true" : "false");
    els.submit.disabled = busy;
  }

  function closeSuggestions() {
    window.clearTimeout(suggestState.timer);
    if (suggestState.controller) {
      suggestState.controller.abort();
      suggestState.controller = null;
    }
    suggestState.items = [];
    suggestState.activeIndex = -1;
    els.suggestions.hidden = true;
    els.suggestions.innerHTML = "";
    els.input.setAttribute("aria-expanded", "false");
    els.inputVs.setAttribute("aria-expanded", "false");
    els.input.removeAttribute("aria-activedescendant");
    els.inputVs.removeAttribute("aria-activedescendant");
  }

  function updateSuggestionHighlight() {
    const options = els.suggestions.querySelectorAll("[role='option']");
    options.forEach((opt, idx) => {
      const active = idx === suggestState.activeIndex;
      opt.classList.toggle("is-active", active);
      opt.setAttribute("aria-selected", String(active));
    });
    if (suggestState.targetInput) {
      if (suggestState.activeIndex >= 0 && options[suggestState.activeIndex]) {
        suggestState.targetInput.setAttribute(
          "aria-activedescendant",
          options[suggestState.activeIndex].id
        );
      } else {
        suggestState.targetInput.removeAttribute("aria-activedescendant");
      }
    }
  }

  function renderSuggestions(items, inputEl) {
    suggestState.targetInput = inputEl;
    suggestState.items = items;
    suggestState.activeIndex = -1;
    if (!items.length) {
      closeSuggestions();
      return;
    }
    els.suggestions.innerHTML = items
      .map(
        (user, idx) => `
        <li class="suggestion-item" role="option" id="suggestion-${idx}" aria-selected="false" data-login="${esc(
          user.login
        )}">
          <img class="suggestion-avatar" src="https://github.com/${encodeURIComponent(
            user.login
          )}.png?size=48" alt="" width="24" height="24" loading="lazy" referrerpolicy="no-referrer" />
          <span class="suggestion-login">@${esc(user.login)}</span>
          ${
            user.type === "Organization"
              ? '<span class="suggestion-type">Org</span>'
              : ""
          }
        </li>`
      )
      .join("");
    els.suggestions.hidden = false;
    inputEl.setAttribute("aria-expanded", "true");
  }

  function pickSuggestion(login) {
    const target = suggestState.targetInput || els.input;
    target.value = login;
    target.removeAttribute("aria-invalid");
    closeSuggestions();
    if (!state.compareOpen) {
      startLookup(login);
      return;
    }
    if (target === els.input && !els.inputVs.value.trim()) {
      els.inputVs.focus();
      return;
    }
    if (els.input.value.trim() && els.inputVs.value.trim()) {
      startLookup(els.input.value, els.inputVs.value);
    }
  }

  function scheduleSuggestions(inputEl) {
    const raw = String(inputEl.value || "").trim();
    if (/github\.com\//i.test(raw)) {
      closeSuggestions();
      return;
    }
    const q = raw.replace(/^@+/, "");
    if (!/^[a-z\d-]{2,39}$/i.test(q)) {
      closeSuggestions();
      return;
    }

    const key = q.toLowerCase();
    const cached = suggestState.cache.get(key);
    if (cached) {
      if (document.activeElement === inputEl) {
        renderSuggestions(cached, inputEl);
      }
      return;
    }

    window.clearTimeout(suggestState.timer);
    if (suggestState.controller) {
      suggestState.controller.abort();
      suggestState.controller = null;
    }

    suggestState.timer = window.setTimeout(async () => {
      const ctrl = new AbortController();
      suggestState.controller = ctrl;
      try {
        const result = await githubRequest(
          `/search/users?q=${encodeURIComponent(q)}&per_page=6`,
          ctrl.signal
        );
        const users = Array.isArray(result?.items)
          ? result.items
              .filter((u) => u && typeof u.login === "string")
              .slice(0, 6)
              .map((u) => ({ login: u.login, type: u.type || "User" }))
          : [];
        suggestState.cache.set(key, users);
        if (suggestState.cache.size > 60) {
          const oldest = suggestState.cache.keys().next().value;
          suggestState.cache.delete(oldest);
        }
        if (document.activeElement === inputEl && !ctrl.signal.aborted) {
          renderSuggestions(users, inputEl);
        }
      } catch {
        /* Autocomplete errors are silent so typing is never disrupted. */
      }
    }, 280);
  }

  function handleSuggestionKeydown(event, inputEl) {
    if (els.suggestions.hidden || !suggestState.items.length) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      suggestState.activeIndex =
        (suggestState.activeIndex + 1) % suggestState.items.length;
      updateSuggestionHighlight();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      suggestState.activeIndex =
        suggestState.activeIndex <= 0
          ? suggestState.items.length - 1
          : suggestState.activeIndex - 1;
      updateSuggestionHighlight();
    } else if (event.key === "Enter" && suggestState.activeIndex >= 0) {
      event.preventDefault();
      const chosen = suggestState.items[suggestState.activeIndex];
      if (chosen) pickSuggestion(chosen.login);
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeSuggestions();
    }
  }
  function clearNotice() {
    els.notice.hidden = true;
    els.noticeTitle.textContent = "";
    els.noticeBody.textContent = "";
  }

  function showFormError(title, body) {
    els.noticeTitle.textContent = title;
    els.noticeBody.textContent = body;
    els.notice.hidden = false;
    window.requestAnimationFrame(() => {
      els.notice.scrollIntoView({
        block: "nearest",
        behavior: prefersReducedMotion() ? "auto" : "smooth"
      });
    });
  }

  function showToast(message) {
    window.clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.add("is-visible");
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove("is-visible");
    }, 2400);
  }

  function setDocumentTitle(profile, profileB) {
    if (!profile) {
      document.title = DEFAULT_TITLE;
      return;
    }
    if (profileB) {
      document.title = `@${profile.login} vs @${profileB.login} · GitHub Timeline`;
      return;
    }
    const displayName = profile.name || profile.login;
    document.title = `${displayName} (@${profile.login}) · GitHub Timeline`;
  }

  function cacheKey(login) {
    return `${CACHE_PREFIX}${login.toLowerCase()}`;
  }

  function readCache(login, options = {}) {
    try {
      const raw = window.localStorage.getItem(cacheKey(login));
      if (!raw) return null;
      const entry = JSON.parse(raw);
      if (
        !entry ||
        typeof entry.savedAt !== "number" ||
        !entry.profile ||
        typeof entry.profile.login !== "string" ||
        !Array.isArray(entry.repos)
      ) {
        window.localStorage.removeItem(cacheKey(login));
        return null;
      }
      if (!options.allowStale && Date.now() - entry.savedAt > CACHE_TTL) {
        return null;
      }
      return entry;
    } catch {
      return null;
    }
  }

  function writeCache(data) {
    try {
      const entry = {
        savedAt: Date.now(),
        profile: data.profile,
        repos: data.repos,
        truncated: Boolean(data.truncated)
      };
      window.localStorage.setItem(cacheKey(data.profile.login), JSON.stringify(entry));
    } catch {
      /* A full or unavailable localStorage should never block the timeline. */
    }
  }

  function readUrlParams() {
    try {
      const params = new URL(window.location.href).searchParams;
      return { u: params.get("u"), vs: params.get("vs") };
    } catch {
      return { u: null, vs: null };
    }
  }

  function writeUrlParams(login, vsLogin, mode) {
    try {
      const url = new URL(window.location.href);
      const sameU = url.searchParams.get("u") === login;
      const sameVs = (url.searchParams.get("vs") || null) === (vsLogin || null);
      if (sameU && sameVs && mode === "push") return;
      url.searchParams.set("u", login);
      if (vsLogin) {
        url.searchParams.set("vs", vsLogin);
      } else {
        url.searchParams.delete("vs");
      }
      const next = `${url.pathname}${url.search}${url.hash}`;
      const historyState = vsLogin ? { login, vs: vsLogin } : { login };
      if (mode === "push") {
        window.history.pushState(historyState, "", next);
      } else {
        window.history.replaceState(historyState, "", next);
      }
    } catch {
      /* file:// and restricted contexts can reject history updates. */
    }
  }

  function removeUrlParams(expectedLogin) {
    try {
      const url = new URL(window.location.href);
      const current = url.searchParams.get("u");
      if (!current && !url.searchParams.get("vs")) return;
      if (
        expectedLogin &&
        current &&
        current.toLowerCase() !== String(expectedLogin).toLowerCase()
      ) {
        return;
      }
      url.searchParams.delete("u");
      url.searchParams.delete("vs");
      const next = `${url.pathname}${url.search}${url.hash}`;
      window.history.replaceState({}, "", next);
    } catch {
      /* Ignore unavailable history APIs. */
    }
  }

  class ApiError extends Error {
    constructor(kind, options = {}) {
      super(kind);
      this.name = "ApiError";
      this.kind = kind;
      this.status = options.status || 0;
      this.resetAt = options.resetAt || null;
    }
  }

  async function githubRequest(path, signal) {
    // Do not leave the skeleton on screen forever if the network stalls.
    const timeout =
      typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(15000)
        : null;
    const requestSignal =
      timeout && typeof AbortSignal.any === "function"
        ? AbortSignal.any([signal, timeout])
        : signal;

    let response = null;
    const canUseProxy =
      typeof window !== "undefined" &&
      window.location &&
      (window.location.protocol === "http:" || window.location.protocol === "https:");

    if (canUseProxy) {
      try {
        const proxied = await fetch(
          `/api/github?path=${encodeURIComponent(path)}`,
          {
            signal: requestSignal,
            headers: { Accept: "application/vnd.github+json" }
          }
        );
        if (proxied.headers.get("x-timeline-proxy") === "1") {
          response = proxied;
        }
      } catch (error) {
        if (error && error.name === "AbortError") throw error;
        /* Fall back to direct GitHub API if proxy is unavailable. */
      }
    }

    if (!response) {
      try {
        response = await fetch(`${API_ROOT}${path}`, {
          signal: requestSignal,
          headers: { Accept: "application/vnd.github+json" }
        });
      } catch (error) {
        if (error && error.name === "AbortError") throw error;
        throw new ApiError("network");
      }
    }

    if (!response.ok) {
      const reset = Number(response.headers.get("x-ratelimit-reset"));
      // GitHub uses 403 for both primary and secondary rate limits, and 429
      // for some abuse limits. Either way the useful advice is the same.
      if (response.status === 403 || response.status === 429) {
        throw new ApiError("rate", {
          status: response.status,
          resetAt: Number.isFinite(reset) && reset > 0 ? reset * 1000 : null
        });
      }
      if (response.status === 404) {
        throw new ApiError("notfound", { status: response.status });
      }
      throw new ApiError("http", { status: response.status });
    }

    try {
      return await response.json();
    } catch {
      throw new ApiError("badjson", { status: response.status });
    }
  }

  async function fetchTimeline(login, signal) {
    const profile = await githubRequest(
      `/users/${encodeURIComponent(login)}`,
      signal
    );
    if (!profile || !profile.login) {
      throw new ApiError("http", { status: 500 });
    }

    const repositories = [];
    const seen = new Set();
    let page = 1;
    let truncated = false;

    for (; page <= MAX_PAGES; page += 1) {
      const batch = await githubRequest(
        `/users/${encodeURIComponent(profile.login)}/repos` +
          `?per_page=${PER_PAGE}&page=${page}&sort=created&direction=desc`,
        signal
      );
      if (!Array.isArray(batch)) throw new ApiError("badjson");
      for (const repo of batch) {
        if (!repo || typeof repo !== "object" || !repo.name || !repo.html_url) {
          continue;
        }
        const id = repo.id ?? repo.full_name ?? repo.name;
        if (seen.has(id)) continue;
        seen.add(id);
        repositories.push(repo);
      }

      if (batch.length < PER_PAGE) break;
      const declared = Number(profile.public_repos);
      if (Number.isFinite(declared) && repositories.length >= declared) break;
    }

    const declaredTotal = Number(profile.public_repos);
    if (
      page > MAX_PAGES &&
      Number.isFinite(declaredTotal) &&
      declaredTotal > repositories.length
    ) {
      truncated = true;
    }

    return {
      profile,
      repos: repositories,
      truncated,
      savedAt: Date.now()
    };
  }

  function isComparing() {
    return Boolean(state.profile && state.profileB);
  }

  function tagRepos(repositories, side, login) {
    return repositories.map((repo) => ({
      ...repo,
      _ownerSide: side,
      _ownerLogin: login
    }));
  }

  function buildYears(repositories) {
    const groups = new Map();
    for (const repo of repositories) {
      const date = toDate(repo.created_at);
      const year = date ? date.getUTCFullYear() : "Undated";
      if (!groups.has(year)) groups.set(year, []);
      groups.get(year).push(repo);
    }
    return [...groups.entries()]
      .map(([year, repos]) => {
        let countA = 0;
        let countB = 0;
        for (const repo of repos) {
          if (repo._ownerSide === "b") countB += 1;
          else countA += 1;
        }
        return { year, repos, count: repos.length, countA, countB };
      })
      .sort((a, b) => yearValue(b.year) - yearValue(a.year));
  }

  function yearValue(year) {
    return year === "Undated" ? Number.NEGATIVE_INFINITY : Number(year);
  }

  function avatarUrl(login) {
    return `https://github.com/${encodeURIComponent(login)}.png?size=240`;
  }

  function renderProfile(profile) {
    const login = profile.login;
    const name = profile.name || login;
    const type =
      profile.type && profile.type !== "User"
        ? `<span class="type-badge">${esc(profile.type)}</span>`
        : "";
    const hireable = profile.hireable
      ? '<span class="type-badge">Open to work</span>'
      : "";
    const bio = String(profile.bio || "").trim();
    const meta = [];

    if (profile.company) {
      meta.push(
        `<li><svg class="icon" aria-hidden="true"><use href="#i-building"></use></svg><span>${esc(
          profile.company
        )}</span></li>`
      );
    }
    if (profile.location) {
      meta.push(
        `<li><svg class="icon" aria-hidden="true"><use href="#i-pin"></use></svg><span>${esc(
          profile.location
        )}</span></li>`
      );
    }
    const website = normalizeWebsite(profile.blog);
    if (website) {
      meta.push(
        `<li><svg class="icon" aria-hidden="true"><use href="#i-link"></use></svg><a href="${esc(
          website.href
        )}" target="_blank" rel="noopener noreferrer">${esc(
          website.label
        )}<span class="sr-only"> (opens in a new tab)</span></a></li>`
      );
    }

    const stats = [
      { value: formatCount(profile.public_repos), label: "Public repos" },
      { value: formatCount(profile.followers), label: "Followers" },
      { value: formatCount(profile.following), label: "Following" },
      {
        value: formatMonthYear(profile.created_at),
        label: "Member since",
        isDate: true
      }
    ];

    return `
      <div class="profile-inner">
        <div class="avatar-frame">
          <img src="${avatarUrl(login)}" alt="" width="112" height="112" referrerpolicy="no-referrer" draggable="false" />
        </div>
        <div class="profile-body">
          <div class="profile-heading">
            <div class="profile-identity">
              <p class="eyebrow"><span class="eyebrow-mark" aria-hidden="true"></span>Public profile ${type}</p>
              <h1 class="profile-name">${esc(name)}</h1>
              <div class="profile-login-row">
                <span class="profile-login">@${esc(login)}</span>
                ${hireable}
              </div>
              <p class="profile-bio${bio ? "" : " is-empty"}">${
                bio ? esc(bio) : "No bio on the public profile."
              }</p>
              ${
                meta.length
                  ? `<ul class="profile-meta">${meta.join("")}</ul>`
                  : ""
              }
            </div>
            <div class="profile-actions">
              <a class="btn-outline" href="https://github.com/${encodeURIComponent(
                login
              )}" target="_blank" rel="noopener noreferrer">
                <svg class="icon icon--fill" aria-hidden="true"><use href="#i-github"></use></svg>
                GitHub profile
                <span class="sr-only"> (opens in a new tab)</span>
              </a>
              <button class="btn-outline" type="button" data-start-compare aria-label="Compare with another profile">
                <svg class="icon" aria-hidden="true"><use href="#i-compare"></use></svg>
                <span>Compare</span>
              </button>
              <button class="btn-outline" type="button" data-copy-link aria-label="Copy link to this timeline">
                <svg class="icon" aria-hidden="true"><use href="#i-copy"></use></svg>
                <span class="copy-label">Copy link</span>
              </button>
            </div>
          </div>
          <div class="profile-stats">
            ${stats
              .map(
                (stat) => `
              <div class="stat">
                <span class="stat-value${stat.isDate ? " is-date" : ""}">${esc(
                  stat.value
                )}</span>
                <span class="stat-label">${esc(stat.label)}</span>
              </div>`
              )
              .join("")}
          </div>
        </div>
      </div>`;
  }

  function computeSummaryStats(profile, repos) {
    let totalStars = 0;
    const langCounts = new Map();
    for (const repo of repos) {
      totalStars += Math.max(0, Number(repo.stargazers_count) || 0);
      if (typeof repo.language === "string" && repo.language) {
        langCounts.set(repo.language, (langCounts.get(repo.language) || 0) + 1);
      }
    }
    let topLanguage = "—";
    let topCount = 0;
    for (const [lang, count] of langCounts.entries()) {
      if (count > topCount) {
        topCount = count;
        topLanguage = lang;
      }
    }
    return {
      publicRepos: formatCount(profile.public_repos),
      stars: formatCount(totalStars),
      topLanguage
    };
  }

  function renderCompareCard(profile, repos, side) {
    const login = profile.login;
    const name = profile.name || login;
    const summary = computeSummaryStats(profile, repos);
    return `
      <div class="compare-card" data-side="${side}">
        <div class="compare-card-head">
          <div class="compare-avatar">
            <img src="${avatarUrl(login)}" alt="" width="56" height="56" referrerpolicy="no-referrer" draggable="false" />
          </div>
          <div class="compare-identity">
            <span class="compare-side-tag" data-side="${side}">${side === "a" ? "Profile A" : "Profile B"}</span>
            <h2 class="compare-name">
              <a href="https://github.com/${encodeURIComponent(login)}" target="_blank" rel="noopener noreferrer">${esc(name)}<span class="sr-only"> (opens in a new tab)</span></a>
            </h2>
            <p class="compare-login">@${esc(login)}</p>
          </div>
        </div>
        <dl class="compare-stats">
          <div><dt>Repos</dt><dd>${esc(summary.publicRepos)}</dd></div>
          <div><dt>Stars</dt><dd>${esc(summary.stars)}</dd></div>
          <div><dt>Top lang</dt><dd>${esc(summary.topLanguage)}</dd></div>
        </dl>
      </div>`;
  }

  function renderComparisonProfile(profileA, profileB, reposA, reposB) {
    return `
      <div class="compare-masthead">
        <div class="compare-masthead-top">
          <div>
            <p class="eyebrow"><span class="eyebrow-mark" aria-hidden="true"></span>Side-by-side timeline</p>
            <h1 class="compare-title">@${esc(profileA.login)} <span class="compare-vs">vs</span> @${esc(profileB.login)}</h1>
          </div>
          <div class="profile-actions">
            <button class="btn-outline" type="button" data-swap-compare aria-label="Swap profiles">
              <svg class="icon" aria-hidden="true"><use href="#i-swap"></use></svg>
              <span>Swap</span>
            </button>
            <button class="btn-outline" type="button" data-copy-link aria-label="Copy link to this comparison">
              <svg class="icon" aria-hidden="true"><use href="#i-copy"></use></svg>
              <span class="copy-label">Copy link</span>
            </button>
            <button class="btn-outline" type="button" data-exit-compare aria-label="Exit comparison and view @${esc(profileA.login)} only">
              <svg class="icon" aria-hidden="true"><use href="#i-close"></use></svg>
              <span>Single view</span>
            </button>
          </div>
        </div>
        <div class="compare-cards">
          ${renderCompareCard(profileA, reposA, "a")}
          ${renderCompareCard(profileB, reposB, "b")}
        </div>
      </div>`;
  }

  function renderChart() {
    const comparing = isComparing();
    const numericYears = state.years.filter(
      (group) => typeof group.year === "number"
    );

    if (comparing) {
      const combinedCount = state.repos.length;
      const numbers = numericYears.map((group) => group.year);
      const range = numbers.length
        ? Math.min(...numbers) === Math.max(...numbers)
          ? String(numbers[0])
          : `${Math.min(...numbers)}–${Math.max(...numbers)}`
        : "";
      els.chartSub.textContent = range
        ? `${formatCount(combinedCount)} combined repos · ${range}`
        : `${formatCount(combinedCount)} combined repos`;
      els.chartLegend.hidden = false;
      els.chartLegend.innerHTML = `
        <span class="legend-item" data-side="a"><span class="legend-dot" aria-hidden="true"></span>@${esc(
          state.profile.login
        )}</span>
        <span class="legend-item" data-side="b"><span class="legend-dot" aria-hidden="true"></span>@${esc(
          state.profileB.login
        )}</span>`;
    } else {
      els.chartLegend.hidden = true;
      els.chartLegend.innerHTML = "";
      const declared = Number(state.profile.public_repos);
      const countText = state.truncated
        ? `${formatCount(state.repos.length)} of ${formatCount(declared)} public repositories`
        : `${formatCount(state.repos.length)} public ${plural(
            state.repos.length,
            "repository",
            "repositories"
          )}`;
      const numbers = numericYears.map((group) => group.year);
      const range = numbers.length
        ? Math.min(...numbers) === Math.max(...numbers)
          ? String(numbers[0])
          : `${Math.min(...numbers)}–${Math.max(...numbers)}`
        : "";
      els.chartSub.textContent = range ? `${countText} · ${range}` : countText;
    }

    els.yearChart.hidden = numericYears.length === 0;
    if (!numericYears.length) {
      els.yearChart.innerHTML = "";
      els.chartHint.textContent = "No dated repositories to chart.";
      els.clearFilter.hidden = true;
      return;
    }

    if (comparing) {
      const maxPerSide = Math.max(
        ...numericYears.map((group) => Math.max(group.countA, group.countB)),
        1
      );
      els.yearChart.innerHTML = numericYears
        .map((group, index) => {
          const widthA = group.countA
            ? Math.max(5, Math.round((group.countA / maxPerSide) * 100))
            : 0;
          const widthB = group.countB
            ? Math.max(5, Math.round((group.countB / maxPerSide) * 100))
            : 0;
          return `
            <button class="year-bar year-bar--compare" type="button" data-year="${group.year}" aria-pressed="false" aria-label="${group.year}: ${group.countA} for @${esc(
            state.profile.login
          )}, ${group.countB} for @${esc(
            state.profileB.login
          )}. Filter the timeline by this year." style="--i:${Math.min(
            index,
            12
          )}">
              <span class="year-bar-label">${group.year}</span>
              <span class="year-bar-track year-bar-track--dual">
                <span class="year-bar-fill year-bar-fill--a" style="--w:${widthA}%"></span>
                <span class="year-bar-fill year-bar-fill--b" style="--w:${widthB}%"></span>
              </span>
              <span class="year-bar-count">${group.countA}/${group.countB}</span>
            </button>`;
        })
        .join("");
      return;
    }

    const max = Math.max(...numericYears.map((group) => group.count), 1);
    els.yearChart.innerHTML = numericYears
      .map((group, index) => {
        const width = Math.max(5, Math.round((group.count / max) * 100));
        return `
          <button class="year-bar" type="button" data-year="${group.year}" aria-pressed="false" aria-label="${group.year}: ${group.count} ${plural(
          group.count,
          "repository",
          "repositories"
        )}. Filter the timeline by this year." style="--i:${Math.min(
          index,
          12
        )}">
            <span class="year-bar-label">${group.year}</span>
            <span class="year-bar-track"><span class="year-bar-fill" style="--w:${width}%"></span></span>
            <span class="year-bar-count">${group.count}</span>
          </button>`;
      })
      .join("");
  }

  function renderEntry(repo) {
    const comparing = isComparing();
    const side = repo._ownerSide || "a";
    const ownerLogin = repo._ownerLogin || state.profile?.login || "";
    const url = safeRepoUrl(repo);
    const name = esc(repo.name || "Untitled repository");
    const description = String(repo.description || "").trim();
    const language = typeof repo.language === "string" ? repo.language : "";
    const stars = Math.max(0, Number(repo.stargazers_count) || 0);
    const forks = Math.max(0, Number(repo.forks_count) || 0);
    const ownerBadge = comparing
      ? `<span class="entry-owner" data-side="${side}">@${esc(ownerLogin)}</span>`
      : "";
    const badges = [
      repo.fork ? '<span class="badge">Fork</span>' : "",
      repo.archived ? '<span class="badge badge-archived">Archived</span>' : ""
    ].join("");

    const meta = [];
    if (language) {
      meta.push(
        `<li><span class="lang-dot" style="background-color:${languageColor(
          language
        )}" aria-hidden="true"></span><span>${esc(language)}</span></li>`
      );
    }
    if (stars > 0) {
      meta.push(
        `<li><svg class="icon" aria-hidden="true"><use href="#i-star"></use></svg><span aria-hidden="true">${formatCount(
          stars
        )}</span><span class="sr-only">${fullNumberFormatter.format(
          stars
        )} stars</span></li>`
      );
    }
    if (forks > 0) {
      meta.push(
        `<li><svg class="icon" aria-hidden="true"><use href="#i-fork"></use></svg><span aria-hidden="true">${formatCount(
          forks
        )}</span><span class="sr-only">${fullNumberFormatter.format(
          forks
        )} forks</span></li>`
      );
    }

    const dateAttribute = repo.created_at
      ? ` datetime="${esc(repo.created_at)}"`
      : "";
    const nameMarkup = url
      ? `<a class="entry-name" href="${esc(
          url
        )}" target="_blank" rel="noopener noreferrer">${name}<svg class="icon" aria-hidden="true"><use href="#i-arrow"></use></svg><span class="sr-only"> (opens in a new tab)</span></a>`
      : `<span class="entry-name">${name}</span>`;

    return `
      <article class="entry"${comparing ? ` data-side="${side}"` : ""}>
        <div class="entry-when">${ownerBadge}<time${dateAttribute}>${esc(
      formatDate(repo.created_at)
    )}</time></div>
        <div class="entry-body">
          <div class="entry-heading">${nameMarkup}${badges}</div>
          <p class="entry-desc${description ? "" : " is-empty"}"${
      description ? ` title="${esc(description)}"` : ""
    }>${description ? esc(description) : "No description provided."}</p>
          ${
            meta.length
              ? `<ul class="entry-meta">${meta.join("")}</ul>`
              : ""
          }
        </div>
      </article>`;
  }

  function syncSortButtons() {
    els.sort
      .querySelectorAll("button[data-sort]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(button.dataset.sort === state.sort)
        )
      );
  }

  function syncChartSelection() {
    els.yearChart
      .querySelectorAll("button[data-year]")
      .forEach((button) =>
        button.setAttribute(
          "aria-pressed",
          String(
            state.yearFilter != null &&
              button.dataset.year === state.yearFilter
          )
        )
      );
    els.clearFilter.hidden = state.yearFilter == null;
  }

  function syncProfileFilter() {
    if (!isComparing()) {
      els.profileFilter.hidden = true;
      els.profileFilter.innerHTML = "";
      return;
    }
    els.profileFilter.hidden = false;
    els.profileFilter.innerHTML = `
      <button type="button" data-profile-filter="all" aria-pressed="${
        state.profileFilter === "all"
      }">All</button>
      <button type="button" data-profile-filter="a" data-side="a" aria-pressed="${
        state.profileFilter === "a"
      }">@${esc(state.profile.login)}</button>
      <button type="button" data-profile-filter="b" data-side="b" aria-pressed="${
        state.profileFilter === "b"
      }">@${esc(state.profileB.login)}</button>`;
  }

  function renderTimeline() {
    const comparing = isComparing();
    const profileFilteredRepos =
      comparing && state.profileFilter !== "all"
        ? state.repos.filter((repo) => repo._ownerSide === state.profileFilter)
        : state.repos;
    const activeYears =
      comparing && state.profileFilter !== "all"
        ? buildYears(profileFilteredRepos)
        : state.years;

    const total = profileFilteredRepos.length;
    const filter = state.yearFilter;
    const filteredGroups =
      filter == null
        ? activeYears
        : activeYears.filter((group) => String(group.year) === filter);
    const visibleCount = filteredGroups.reduce(
      (sum, group) => sum + group.count,
      0
    );

    els.timeline.classList.remove("is-entering");
    els.timeline.dataset.compare = comparing ? "true" : "false";
    els.timeline.dataset.profileFilter = comparing ? state.profileFilter : "all";
    els.recordCount.textContent = String(visibleCount);
    els.sort.hidden = state.repos.length === 0;
    els.filterNote.hidden = filter == null;
    els.clearFilter.hidden = filter == null;
    els.chartHint.textContent =
      filter == null ? "Select a year to filter" : `Showing ${filter} only`;
    syncSortButtons();
    syncProfileFilter();
    syncChartSelection();

    if (filter != null) {
      els.filterNote.innerHTML = `<span class="filter-chip">${esc(
        filter
      )}</span><span>Showing ${visibleCount} of ${total} ${plural(
        total,
        "repository",
        "repositories"
      )} created in ${esc(
        filter
      )}.</span><button class="text-button" type="button" data-clear-filter>Clear filter</button>`;
    } else {
      els.filterNote.innerHTML = "";
    }

    if (!total) {
      els.dashboard.classList.add("is-empty");
      els.timeline.innerHTML = "";
      els.timeline.hidden = true;
      els.emptyRecord.hidden = false;
      if (comparing) {
        const who =
          state.profileFilter === "a"
            ? `@${state.profile.login}`
            : state.profileFilter === "b"
            ? `@${state.profileB.login}`
            : `@${state.profile.login} and @${state.profileB.login}`;
        els.emptyRecord.innerHTML = `
          <p class="empty-mark">0</p>
          <h3>No public repositories to show</h3>
          <p><strong>${esc(who)}</strong> ${
          state.yearFilter != null
            ? `had no public repositories created in ${esc(state.yearFilter)}.`
            : "has no public repositories."
        }</p>`;
        els.live.textContent = `No public repositories found for ${who}.`;
      } else {
        els.emptyRecord.innerHTML = `
          <p class="empty-mark">0</p>
          <h3>No public repositories yet</h3>
          <p><strong>@${esc(
            state.profile.login
          )}</strong> has no public repositories. Try another profile above, or <a href="https://github.com/${encodeURIComponent(
          state.profile.login
        )}" target="_blank" rel="noopener noreferrer">view this profile on GitHub</a>.</p>`;
        els.live.textContent = `No public repositories found for @${state.profile.login}.`;
      }
      return;
    }

    els.dashboard.classList.remove("is-empty");
    els.timeline.hidden = false;
    els.emptyRecord.hidden = true;
    els.emptyRecord.innerHTML = "";

    if (filter == null && state.sort === "stars") {
      const flat = sortRepos(profileFilteredRepos);
      els.timeline.innerHTML = `<div class="entries entries--flat">${flat
        .map(renderEntry)
        .join("")}</div>`;
      return;
    }

    let groups = [...filteredGroups];
    if (filter == null && state.sort === "oldest") groups.reverse();

    const useTwoLane = comparing && state.profileFilter === "all";
    els.timeline.innerHTML = groups
      .map((group, index) => {
        const entries = sortRepos(group.repos);
        return `
          <section class="year-block" style="--n:${Math.min(
            index,
            8
          )}" aria-label="Repositories created in ${esc(group.year)}">
            <div class="year-head">
              <h3 class="year-num">${esc(group.year)}</h3>
              <span class="year-total">${group.count} ${plural(
          group.count,
          "repo",
          "repos"
        )}</span>
              <span class="year-rule" aria-hidden="true"></span>
            </div>
            <div class="entries${useTwoLane ? " entries--compare" : ""}">${entries
          .map(renderEntry)
          .join("")}</div>
          </section>`;
      })
      .join("");
  }

  function updateRailNote() {
    if (isComparing()) {
      if (state.truncated) {
        els.railNote.innerHTML =
          "Showing up to the <strong>500 most recently created</strong> public repositories per profile. Profiles are cached for 15 minutes.";
      } else {
        els.railNote.innerHTML =
          "Only <strong>public repositories</strong> are shown for both profiles. Profiles are cached for 15 minutes to respect GitHub&rsquo;s API limits.";
      }
      return;
    }
    const declared = Number(state.profile.public_repos);
    const shown = state.repos.length;
    if (state.truncated) {
      els.railNote.innerHTML = `Showing the <strong>${formatCount(
        shown
      )} most recently created</strong> of ${formatCount(
        declared
      )} public repositories. Profiles are cached for 15 minutes to respect GitHub&rsquo;s API limits.`;
    } else if (Number.isFinite(declared) && declared > shown) {
      els.railNote.innerHTML = `GitHub returned <strong>${formatCount(
        shown
      )}</strong> of ${formatCount(
        declared
      )} public repositories for this profile. Profiles are cached for 15 minutes.`;
    } else {
      els.railNote.innerHTML =
        "Only <strong>public repositories</strong> are shown. Profiles are cached for 15 minutes to respect GitHub&rsquo;s API limits.";
    }
  }

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function playEntrance() {
    window.clearTimeout(entranceTimer);
    els.results.classList.add("is-entering");
    els.yearChart.classList.add("is-entering");
    els.timeline.classList.add("is-entering");
    entranceTimer = window.setTimeout(() => {
      els.results.classList.remove("is-entering");
      els.yearChart.classList.remove("is-entering");
      els.timeline.classList.remove("is-entering");
    }, 1400);
  }

  function setProfileFilter(filter) {
    if (!["all", "a", "b"].includes(filter)) return;
    if (state.profileFilter === filter) return;
    state.profileFilter = filter;
    renderTimeline();
    if (filter === "all") {
      els.live.textContent = "Showing repositories from both profiles.";
    } else {
      const who = filter === "a" ? state.profile?.login : state.profileB?.login;
      els.live.textContent = `Showing repositories for @${who} only.`;
    }
  }
  function clearYearFilter() {
    if (state.yearFilter == null) return;
    state.yearFilter = null;
    renderTimeline();
    els.live.textContent = `Showing all ${state.repos.length} repositories.`;
  }

  function setSort(sort) {
    if (!["newest", "oldest", "stars"].includes(sort)) return;
    if (state.sort === sort) return;
    state.sort = sort;
    renderTimeline();
    els.live.textContent =
      sort === "stars"
        ? "Repositories sorted by most starred."
        : sort === "oldest"
        ? "Repositories sorted from oldest to newest."
        : "Repositories sorted from newest to oldest.";
  }

  function applyYearFilter(year) {
    state.yearFilter = state.yearFilter === year ? null : year;
    renderTimeline();

    if (state.yearFilter) {
      const group = state.years.find(
        (item) => String(item.year) === state.yearFilter
      );
      const count = group ? group.count : 0;
      els.live.textContent = `Showing ${count} ${plural(
        count,
        "repository",
        "repositories"
      )} created in ${state.yearFilter}.`;
      // On smaller screens the chart sits above the timeline, so bring the
      // filtered record into view. On desktop, only do so if the reader has
      // already scrolled past it.
      const recordTop = els.record.getBoundingClientRect().top;
      if (
        window.matchMedia("(max-width: 1024px)").matches ||
        recordTop < 0
      ) {
        els.record.scrollIntoView({
          behavior: prefersReducedMotion() ? "auto" : "smooth",
          block: "start"
        });
      }
    } else {
      els.live.textContent = `Showing all ${state.repos.length} repositories.`;
    }
  }

  async function copyProfileLink(button) {
    if (!state.profile) return;
    let link;
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("u", state.profile.login);
      if (state.profileB) {
        url.searchParams.set("vs", state.profileB.login);
      } else {
        url.searchParams.delete("vs");
      }
      link = url.href;
    } catch {
      link = state.profileB
        ? `?u=${encodeURIComponent(state.profile.login)}&vs=${encodeURIComponent(
            state.profileB.login
          )}`
        : `?u=${encodeURIComponent(state.profile.login)}`;
    }

    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(link);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const area = document.createElement("textarea");
        area.value = link;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        copied = document.execCommand("copy");
        area.remove();
      } catch {
        copied = false;
      }
    }

    if (!copied) {
      showToast("Could not copy — use the address bar");
      return;
    }

    showToast("Timeline link copied");
    const label = button.querySelector(".copy-label");
    const use = button.querySelector("use");
    button.classList.add("is-copied");
    if (label) label.textContent = "Copied";
    if (use) use.setAttribute("href", "#i-check");
    window.setTimeout(() => {
      button.classList.remove("is-copied");
      if (label) label.textContent = "Copy link";
      if (use) use.setAttribute("href", "#i-copy");
    }, 2000);
  }

  function beginLoading(login, loginB) {
    clearNotice();
    window.clearTimeout(entranceTimer);
    els.results.classList.remove("is-entering");
    els.yearChart.classList.remove("is-entering");
    els.timeline.classList.remove("is-entering");
    const label = loginB ? `@${login} and @${loginB}` : `@${login}`;
    els.loadingLogin.textContent = label;
    setBusy(true);
    setView("loading");
    document.title = `Looking up ${label} — GitHub Timeline`;
    els.live.textContent = `Loading public repositories for ${label}.`;
  }

  function finishLookup(dataA, dataB, animate) {
    controller = null;
    const profileA = dataA.profile;
    const reposA = Array.isArray(dataA.repos)
      ? dataA.repos.filter((repo) => repo && repo.name)
      : [];

    state.profile = profileA;
    state.reposA = reposA;
    state.truncatedA = Boolean(dataA.truncated);

    if (dataB && dataB.profile) {
      const profileB = dataB.profile;
      const reposB = Array.isArray(dataB.repos)
        ? dataB.repos.filter((repo) => repo && repo.name)
        : [];
      state.profileB = profileB;
      state.reposB = reposB;
      state.truncatedB = Boolean(dataB.truncated);
      state.repos = [
        ...tagRepos(reposA, "a", profileA.login),
        ...tagRepos(reposB, "b", profileB.login)
      ];
      state.truncated = state.truncatedA || state.truncatedB;
      setCompareOpen(true, { clearInput: false });
      els.input.value = profileA.login;
      els.inputVs.value = profileB.login;
      writeUrlParams(profileA.login, profileB.login, "replace");
      els.profile.innerHTML = renderComparisonProfile(
        profileA,
        profileB,
        reposA,
        reposB
      );
      setDocumentTitle(profileA, profileB);
    } else {
      state.profileB = null;
      state.reposB = [];
      state.truncatedB = false;
      state.repos = reposA;
      state.truncated = state.truncatedA;
      setCompareOpen(false);
      els.input.value = profileA.login;
      writeUrlParams(profileA.login, null, "replace");
      els.profile.innerHTML = renderProfile(profileA);
      setDocumentTitle(profileA, null);
    }

    state.years = buildYears(state.repos);
    state.yearFilter = null;
    state.profileFilter = "all";
    state.sort = "newest";

    setBusy(false);
    clearNotice();
    els.input.removeAttribute("aria-invalid");
    els.inputVs.removeAttribute("aria-invalid");

    renderChart();
    renderTimeline();
    updateRailNote();
    setView("results");
    if (animate) playEntrance();

    if (state.profileB) {
      els.live.textContent = `Comparing @${profileA.login} and @${state.profileB.login} across ${state.repos.length} public repositories.`;
    } else {
      els.live.textContent = `Showing ${reposA.length} public ${plural(
        reposA.length,
        "repository",
        "repositories"
      )} for ${profileA.name || profileA.login}.`;
    }
  }

  function handleLookupError(error, failedLogin, preserved = {}) {
    if (!error || error.name === "AbortError") return;

    controller = null;
    state.loadingToken += 1;
    state.profile = null;
    state.profileB = null;
    state.repos = [];
    state.reposA = [];
    state.reposB = [];
    state.years = [];
    state.yearFilter = null;
    state.profileFilter = "all";
    state.truncated = false;
    state.truncatedA = false;
    state.truncatedB = false;
    state.sort = "newest";

    setBusy(false);
    window.clearTimeout(entranceTimer);
    els.results.classList.remove("is-entering");
    els.yearChart.classList.remove("is-entering");
    els.timeline.classList.remove("is-entering");
    els.profile.innerHTML = "";
    els.timeline.innerHTML = "";
    els.emptyRecord.hidden = true;
    els.emptyRecord.innerHTML = "";
    els.filterNote.hidden = true;
    els.dashboard.classList.remove("is-empty");
    setView("landing");
    setDocumentTitle(null);
    removeUrlParams(preserved.loginA || failedLogin);
    if (preserved.loginA != null) els.input.value = preserved.loginA;
    else els.input.value = failedLogin;
    if (preserved.loginB != null) {
      setCompareOpen(true, { clearInput: false });
      els.inputVs.value = preserved.loginB;
    }
    els.input.removeAttribute("aria-invalid");
    els.inputVs.removeAttribute("aria-invalid");
    if (preserved.failedSide === "b") {
      els.inputVs.setAttribute("aria-invalid", "true");
    } else {
      els.input.setAttribute("aria-invalid", "true");
    }

    let title = "Something went wrong";
    let body = "We couldn't build this timeline. Please try again.";

    if (error.kind === "notfound") {
      title = `No profile found for @${failedLogin}`;
      body =
        "We couldn't find that username on GitHub. Check the spelling, or paste a full github.com profile URL.";
    } else if (error.kind === "rate") {
      title = "GitHub's rate limit has been reached";
      body =
        "The anonymous GitHub API allows 60 requests an hour, and this network has used them all.";
      if (error.resetAt) {
        try {
          const resetTime = new Intl.DateTimeFormat(undefined, {
            hour: "numeric",
            minute: "2-digit"
          }).format(new Date(error.resetAt));
          body += ` Try again after ${resetTime}.`;
        } catch {
          body += " Try again a little later.";
        }
      } else {
        body += " Try again a little later.";
      }
    } else if (error.kind === "network") {
      title = "Couldn't reach GitHub";
      body =
        "The request didn't make it through. Check your connection and try again.";
    } else if (error.kind === "http") {
      title = "GitHub couldn't complete the request";
      body = `GitHub returned an error${
        error.status ? ` (HTTP ${error.status})` : ""
      }. Please try again in a moment.`;
    }

    showFormError(title, body);
    els.live.textContent = title;
  }

  function resetToLanding(options = {}) {
    state.loadingToken += 1;
    if (controller) {
      controller.abort();
      controller = null;
    }
    setBusy(false);
    state.profile = null;
    state.profileB = null;
    state.repos = [];
    state.reposA = [];
    state.reposB = [];
    state.years = [];
    state.yearFilter = null;
    state.profileFilter = "all";
    state.truncated = false;
    state.truncatedA = false;
    state.truncatedB = false;
    state.sort = "newest";
    window.clearTimeout(entranceTimer);
    els.results.classList.remove("is-entering");
    els.yearChart.classList.remove("is-entering");
    els.timeline.classList.remove("is-entering");
    els.profile.innerHTML = "";
    els.timeline.innerHTML = "";
    els.emptyRecord.hidden = true;
    els.emptyRecord.innerHTML = "";
    els.filterNote.hidden = true;
    els.dashboard.classList.remove("is-empty");
    els.input.removeAttribute("aria-invalid");
    els.inputVs.removeAttribute("aria-invalid");
    clearNotice();
    setView("landing");
    setDocumentTitle(null);
    els.live.textContent = "";
    if (options.clearInput) {
      els.input.value = "";
      setCompareOpen(false);
    }
  }

  async function fetchUserWithCache(login, signal) {
    const cached = readCache(login);
    if (cached) return cached;
    try {
      const data = await fetchTimeline(login, signal);
      writeCache(data);
      return data;
    } catch (error) {
      if (error && error.kind === "rate") {
        const stale = readCache(login, { allowStale: true });
        if (stale) {
          showToast("Showing cached timeline — GitHub rate limit reached");
          return stale;
        }
      }
      throw error;
    }
  }

  async function startLookup(rawA, rawB, options = {}) {
    const opts =
      rawB && typeof rawB === "object" && !Array.isArray(rawB) ? rawB : options;
    const rawVs = typeof rawB === "string" ? rawB : "";
    const attemptedA = String(rawA ?? "").trim();
    const attemptedB = String(rawVs ?? "").trim();
    const wantsCompare = Boolean(attemptedB);

    els.input.removeAttribute("aria-invalid");
    els.inputVs.removeAttribute("aria-invalid");
    clearNotice();

    if (!attemptedA) {
      if (state.view !== "results") setView("landing");
      els.input.setAttribute("aria-invalid", "true");
      showFormError(
        "A username, please",
        "Enter a GitHub username to build a timeline. You can also paste a profile URL."
      );
      return;
    }

    const loginA = parseLogin(attemptedA);
    if (!isValidLogin(loginA)) {
      if (state.view !== "results") setView("landing");
      els.input.setAttribute("aria-invalid", "true");
      showFormError(
        "That isn’t a valid GitHub username",
        "Use letters, numbers and single hyphens — up to 39 characters. A full github.com profile URL works too."
      );
      els.live.textContent = "That isn’t a valid GitHub username.";
      return;
    }

    let loginB = null;
    if (wantsCompare) {
      loginB = parseLogin(attemptedB);
      if (!isValidLogin(loginB)) {
        if (state.view !== "results") setView("landing");
        setCompareOpen(true, { clearInput: false });
        els.inputVs.setAttribute("aria-invalid", "true");
        showFormError(
          "The second username isn’t valid",
          "Use letters, numbers and single hyphens — up to 39 characters. A full github.com profile URL works too."
        );
        els.live.textContent = "The second GitHub username isn’t valid.";
        return;
      }
      if (loginA.toLowerCase() === loginB.toLowerCase()) {
        if (state.view !== "results") setView("landing");
        setCompareOpen(true, { clearInput: false });
        els.inputVs.setAttribute("aria-invalid", "true");
        showFormError(
          "Choose two different profiles",
          `@${loginA} cannot be compared with itself. Enter a different second username.`
        );
        els.live.textContent = "Choose two different GitHub usernames to compare.";
        return;
      }
    }

    const token = ++state.loadingToken;
    if (controller) {
      controller.abort();
      controller = null;
    }

    if (opts.pushUrl !== false) {
      writeUrlParams(loginA, loginB, "push");
    }

    els.input.value = loginA;
    if (loginB) {
      setCompareOpen(true, { clearInput: false });
      els.inputVs.value = loginB;
    } else {
      setCompareOpen(false);
    }

    const cachedA = readCache(loginA);
    const cachedB = loginB ? readCache(loginB) : null;
    if (cachedA && (!loginB || cachedB)) {
      finishLookup(cachedA, cachedB, true);
      return;
    }

    controller = new AbortController();
    beginLoading(loginA, loginB);

    if (!loginB) {
      try {
        const dataA = await fetchUserWithCache(loginA, controller.signal);
        if (token !== state.loadingToken) return;
        finishLookup(dataA, null, true);
      } catch (error) {
        if (token !== state.loadingToken) return;
        if (error && error.name === "AbortError") return;
        handleLookupError(error, loginA, { loginA, failedSide: "a" });
      } finally {
        if (token === state.loadingToken) setBusy(false);
      }
      return;
    }

    let failedSide = "a";
    let failedLogin = loginA;
    try {
      const promiseA = fetchUserWithCache(loginA, controller.signal).catch(
        (error) => {
          failedSide = "a";
          failedLogin = loginA;
          throw error;
        }
      );
      const promiseB = fetchUserWithCache(loginB, controller.signal).catch(
        (error) => {
          failedSide = "b";
          failedLogin = loginB;
          throw error;
        }
      );
      const [dataA, dataB] = await Promise.all([promiseA, promiseB]);
      if (token !== state.loadingToken) return;
      finishLookup(dataA, dataB, true);
    } catch (error) {
      if (token !== state.loadingToken) return;
      if (error && error.name === "AbortError") return;
      handleLookupError(error, failedLogin, {
        loginA,
        loginB,
        failedSide
      });
    } finally {
      if (token === state.loadingToken) setBusy(false);
    }
  }

  function handlePopState() {
    const { u: rawU, vs: rawVs } = readUrlParams();
    if (!rawU) {
      resetToLanding({ clearInput: true });
      return;
    }
    const loginA = parseLogin(rawU);
    if (!isValidLogin(loginA)) {
      resetToLanding({ clearInput: true });
      removeUrlParams();
      showFormError(
        "That link isn’t valid",
        "The shared link does not contain a valid GitHub username. Enter one above to start."
      );
      return;
    }
    const loginB = rawVs ? parseLogin(rawVs) : "";
    if (rawVs && !isValidLogin(loginB)) {
      resetToLanding({ clearInput: true });
      removeUrlParams();
      showFormError(
        "That link isn’t valid",
        "The shared comparison link does not contain valid GitHub usernames."
      );
      return;
    }
    els.input.value = loginA;
    if (loginB) {
      setCompareOpen(true, { clearInput: false });
      els.inputVs.value = loginB;
      startLookup(loginA, loginB, { pushUrl: false });
    } else {
      setCompareOpen(false);
      startLookup(loginA, "", { pushUrl: false });
    }
  }

  // ---------- events ----------

  els.form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (state.busy) return;
    closeSuggestions();
    startLookup(
      els.input.value,
      state.compareOpen ? els.inputVs.value : ""
    );
  });

  els.compareToggle.addEventListener("click", () => {
    if (state.busy) return;
    closeSuggestions();
    const next = !state.compareOpen;
    setCompareOpen(next, { focus: next, clearInput: !next });
    if (!next && !els.notice.hidden) clearNotice();
  });

  els.input.addEventListener("input", () => {
    els.input.removeAttribute("aria-invalid");
    if (!els.notice.hidden) clearNotice();
    scheduleSuggestions(els.input);
  });

  els.inputVs.addEventListener("input", () => {
    els.inputVs.removeAttribute("aria-invalid");
    if (!els.notice.hidden) clearNotice();
    scheduleSuggestions(els.inputVs);
  });

  els.input.addEventListener("keydown", (event) =>
    handleSuggestionKeydown(event, els.input)
  );

  els.inputVs.addEventListener("keydown", (event) =>
    handleSuggestionKeydown(event, els.inputVs)
  );

  els.suggestions.addEventListener("mousedown", (event) => {
    const item = event.target.closest(".suggestion-item[data-login]");
    if (!item) return;
    event.preventDefault();
    pickSuggestion(item.dataset.login);
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".search-wrap")) {
      closeSuggestions();
    }
  });

  els.noticeClose.addEventListener("click", () => {
    els.input.removeAttribute("aria-invalid");
    els.inputVs.removeAttribute("aria-invalid");
    clearNotice();
  });

  els.examples.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-login]");
    if (!button || state.busy) return;
    const clicked = button.dataset.login;
    if (state.compareOpen && els.input.value.trim()) {
      els.inputVs.value = clicked;
      startLookup(els.input.value, clicked);
      return;
    }
    els.input.value = clicked;
    startLookup(clicked);
  });

  els.sort.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-sort]");
    if (!button) return;
    setSort(button.dataset.sort);
  });

  els.profileFilter.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-profile-filter]");
    if (!button) return;
    setProfileFilter(button.dataset.profileFilter);
  });

  els.yearChart.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-year]");
    if (!button) return;
    applyYearFilter(button.dataset.year);
  });

  els.results.addEventListener("click", (event) => {
    const clear = event.target.closest("[data-clear-filter]");
    if (clear) {
      clearYearFilter();
      return;
    }
    const copy = event.target.closest("[data-copy-link]");
    if (copy) {
      copyProfileLink(copy);
      return;
    }
    const startCompare = event.target.closest("[data-start-compare]");
    if (startCompare && state.profile) {
      setCompareOpen(true, { focus: true });
      els.input.value = state.profile.login;
      els.lookup.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "nearest"
      });
      return;
    }
    const swapCompare = event.target.closest("[data-swap-compare]");
    if (swapCompare && isComparing()) {
      startLookup(state.profileB.login, state.profile.login);
      return;
    }
    const exitCompare = event.target.closest("[data-exit-compare]");
    if (exitCompare && state.profile) {
      startLookup(state.profile.login, "");
    }
  });

  window.addEventListener("popstate", handlePopState);

  // ---------- boot ----------

  const { u: initialLogin, vs: initialVs } = readUrlParams();
  if (initialLogin) {
    const loginA = parseLogin(initialLogin);
    const loginB = initialVs ? parseLogin(initialVs) : "";
    if (isValidLogin(loginA) && (!initialVs || isValidLogin(loginB))) {
      els.input.value = loginA;
      if (loginB) {
        setCompareOpen(true, { clearInput: false });
        els.inputVs.value = loginB;
        startLookup(loginA, loginB, { pushUrl: false });
      } else {
        startLookup(loginA, "", { pushUrl: false });
      }
    } else {
      removeUrlParams();
      els.input.value = initialLogin;
      if (initialVs) {
        setCompareOpen(true, { clearInput: false });
        els.inputVs.value = initialVs;
      }
      setView("landing");
      showFormError(
        "That link isn’t valid",
        "The shared link does not contain a valid GitHub username. Enter one above to start."
      );
    }
  } else {
    setView("landing");
    setBusy(false);
    setDocumentTitle(null);
  }
})();
