(() => {
  const root = document.documentElement;
  const savedTheme = localStorage.getItem("okf-docs-theme");
  if (savedTheme === "dark" || (!savedTheme && matchMedia("(prefers-color-scheme: dark)").matches)) {
    root.dataset.theme = "dark";
  }

  document.querySelector(".theme-toggle")?.addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    localStorage.setItem("okf-docs-theme", next);
  });

  const sidebar = document.querySelector(".sidebar");
  const navToggle = document.querySelector(".nav-toggle");
  navToggle?.addEventListener("click", () => {
    const open = sidebar?.classList.toggle("open") ?? false;
    navToggle.setAttribute("aria-expanded", String(open));
  });

  const search = document.querySelector("#doc-search");
  function matchDecision(item, pattern) {
    const excerpt = item.querySelector(".decision-match");
    excerpt.replaceChildren();
    if (!pattern) return false;
    for (const line of item.dataset.decision.split("\n")) {
      const hit = pattern.exec(line);
      if (!hit) continue;
      const before = [...line.slice(0, hit.index).split(/[。！？]/).pop().trimStart()];
      const after = [...line.slice(hit.index + hit[0].length).match(/^[^。！？]*[。！？]?/)[0]];
      const mark = document.createElement("mark");
      mark.textContent = hit[0];
      excerpt.replaceChildren(
        (before.length > 32 ? "…" : "") + before.slice(-32).join(""),
        mark,
        after.slice(0, 32).join("") + (after.length > 32 ? "…" : ""),
      );
      return true;
    }
    return false;
  }

  const filter = document.querySelector(".site-nav li[data-trust]") && document.querySelector(".trust-filter");
  let appliedInput, appliedTier;
  function filterNavigation(event) {
    const tier = filter?.querySelector("input:checked")?.value || "";
    const input = search.value.trim();
    // History may restore controls silently. Keep manual folder toggles if nothing changed.
    if (event?.type === "pageshow" && input === appliedInput && tier === appliedTier) return;
    appliedInput = input;
    appliedTier = tier;
    const counts = new Map();
    const query = input.toLocaleLowerCase("ja");
    // Match literally on the original text: Unicode lowercasing can change character offsets.
    const pattern = input && input.length <= 320 && new RegExp(input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "iu");
    let matches = 0;
    document.querySelectorAll(".site-nav li[data-search]").forEach((item) => {
      const inDecision = item.dataset.decision && matchDecision(item, pattern);
      const found = inDecision || item.dataset.search.includes(query);
      const trust = item.dataset.trust;
      if (found && trust) counts.set(trust, (counts.get(trust) || 0) + 1);
      item.hidden = !found || (!!tier && trust !== tier);
      if (!item.hidden) matches++;
    });
    filter?.querySelectorAll("[data-count]").forEach((counter) => {
      counter.textContent = String(counts.get(counter.dataset.count) || 0);
    });
    const status = document.querySelector("#doc-search-status");
    if (status) {
      status.textContent = tier ? `該当する概念：${matches} 件` : query ? `${matches} 件が一致` : "";
    }
    document.querySelectorAll(".site-nav details").forEach((directory) => {
      const visible = [...directory.querySelectorAll("li[data-search]")].some((item) => !item.hidden);
      directory.parentElement.hidden = !visible;
      directory.open = (query || tier) ? visible : directory.dataset.current === "true";
    });
    document.querySelectorAll(".site-nav section").forEach((section) => {
      section.hidden = ![...section.querySelectorAll("li[data-search]")].some((item) => !item.hidden);
    });
  }
  search?.addEventListener("input", filterNavigation);
  if (search && filter) {
    filter.hidden = false;
    filter.addEventListener("change", filterNavigation);
    window.addEventListener("pageshow", filterNavigation);
    filterNavigation();
  }

  document.querySelectorAll('.backlog-progress').forEach((progress) => {
    const tools = progress.querySelector('.backlog-tools');
    if (!tools) return;
    tools.hidden = false;
    const toggle = tools.querySelector('.backlog-view-toggle');
    toggle.addEventListener('click', () => {
      const board = progress.classList.toggle('backlog-kanban');
      toggle.setAttribute('aria-pressed', String(board));
      toggle.textContent = board ? 'リスト表示' : 'カンバン表示';
    });
    const input = tools.querySelector('.backlog-search');
    input.addEventListener('input', () => {
      const query = input.value.trim().toLowerCase();
      let visible = 0;
      progress.querySelectorAll('.backlog-group').forEach((group) => {
        if (query && !('beforeSearchOpen' in group.dataset)) group.dataset.beforeSearchOpen = String(group.open);
        let matches = 0;
        group.querySelectorAll('.backlog-card').forEach((card) => {
          card.hidden = !!query && !card.dataset.backlogSearch.includes(query);
          if (!card.hidden) matches++;
        });
        visible += matches;
        group.hidden = !!query && !matches;
        if (query) group.open = !!matches;
        else if ('beforeSearchOpen' in group.dataset) {
          group.open = group.dataset.beforeSearchOpen === 'true';
          delete group.dataset.beforeSearchOpen;
        }
      });
      tools.querySelector('.backlog-search-status').textContent = query ? `${visible} 件が一致` : '';
    });
  });

  const diagrams = document.querySelectorAll(".mermaid[data-mermaid-source]");
  if (diagrams.length) {
    import("https://cdn.jsdelivr.net/npm/mermaid@11.15.0/dist/mermaid.esm.min.mjs")
      .then(({ default: mermaid }) => {
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: root.dataset.theme === "dark" ? "dark" : "default" });
        return mermaid.run({ nodes: diagrams });
      })
      .catch(() => {
        diagrams.forEach((diagram) => diagram.classList.add("mermaid-fallback"));
      });
  }

  document.querySelectorAll("a[href^='http']").forEach((link) => {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  });
})();
