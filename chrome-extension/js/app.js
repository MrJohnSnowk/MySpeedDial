/* MySpeedDial
 * Main application logic. Data is stored locally in the browser.
 * Backup format: JSON (schemaVersion: 2). Images are stored as URL references.
 */
(() => {
  "use strict";

  const STORAGE_KEY = "mySpeedDialState";
  const LEGACY_KEY = "mySpeedDial";
  const DEFAULT_SETTINGS = {
    theme: "dark",
    backgroundColor: "#171923",
    accentColor: "#829cff",
    backgroundImage: "",
    tileWidth: 190,
    columns: 0,
    tileGap: 25,
    tileRadius: 19,
    // Kept for compatibility with older backups; current layout is responsive.
    pageWidth: 1400,
    tileRatio: 1.15,
    tileBackgroundColor: "#27344d",
    tileBackgroundOpacity: 100,
    reflection: true,
    showTileTitles: true,
    tileTitleColor: "#ffffff",
    tileTitleOpacity: 100,
    reflectionDistance: 4,
    reflectionOpacity: 100
  };

  const makeId = () => (window.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);

  const defaultGroups = () => [
    { id: "work", name: "Робота" },
    { id: "development", name: "Програмування" },
    { id: "news", name: "Новини" },
    { id: "entertainment", name: "Розваги" }
  ];

  const defaultBookmarks = () => [
    { id: "bookmark-google", title: "Google", url: "https://google.com", imageUrl: "https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=800", groupId: "work" },
    { id: "bookmark-youtube", title: "YouTube", url: "https://youtube.com", imageUrl: "https://images.unsplash.com/photo-1492619375914-88005aa9e8fb?w=800", groupId: "entertainment" },
    { id: "bookmark-github", title: "GitHub", url: "https://github.com", imageUrl: "https://images.unsplash.com/photo-1556075798-4825dfaaf498?w=800", groupId: "development" }
  ];

  function createDefaultState() {
    return {
      schemaVersion: 1,
      groups: defaultGroups(),
      bookmarks: defaultBookmarks(),
      settings: { ...DEFAULT_SETTINGS },
      activeGroup: "all"
    };
  }

  function isHttpUrl(value, allowEmpty = false) {
    if (!value && allowEmpty) return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:";
    } catch {
      return false;
    }
  }

  function migrateLegacyData() {
    try {
      const raw = localStorage.getItem(LEGACY_KEY);
      if (!raw) return null;
      const oldBookmarks = JSON.parse(raw);
      if (!Array.isArray(oldBookmarks)) return null;
      const names = ["Робота", "Програмування", "Новини", "Розваги"];
      const groups = names.map((name, index) => ({ id: "legacy-" + index, name }));
      const bookmarks = oldBookmarks.filter(item => item && isHttpUrl(item.url)).map(item => {
        const group = groups.find(entry => entry.name === item.group) || groups[0];
        return {
          id: String(item.id || makeId()),
          title: String(item.title || "Без назви").slice(0, 80),
          url: item.url,
          imageUrl: isHttpUrl(item.imageUrl, true) ? (item.imageUrl || "") : "",
          note: String(item.note || "").trim().slice(0, 500),
          groupId: group.id
        };
      });
      return { schemaVersion: 1, groups, bookmarks, settings: { ...DEFAULT_SETTINGS }, activeGroup: "all" };
    } catch {
      return null;
    }
  }

  // Keep unreadable primary data untouched until the user explicitly restores a backup.
  let storageRecoveryRequired = false;
  let storageWarningShown = false;

  function loadState() {
    let raw;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
    } catch (error) {
      storageRecoveryRequired = true;
      console.error("Не вдалося отримати доступ до сховища MySpeedDial:", error);
      return createDefaultState();
    }
    if (raw) {
      try {
        return normalizeImportedState(JSON.parse(raw));
      } catch (error) {
        storageRecoveryRequired = true;
        console.error("Збережені дані MySpeedDial не пройшли перевірку:", error);
        return createDefaultState();
      }
    }
    return migrateLegacyData() || createDefaultState();
  }

  function normalizeImportedState(input) {
    if (!input || typeof input !== "object") throw new Error("Файл не містить коректного об'єкта.");
    let data = input.data && typeof input.data === "object" ? input.data : input;
    if (Array.isArray(data)) {
      const legacy = data;
      data = { bookmarks: legacy, groups: defaultGroups(), settings: DEFAULT_SETTINGS };
    }
    if (input.app && input.app !== "MySpeedDial") throw new Error("Це резервна копія іншої програми.");
    if (input.schemaVersion && Number(input.schemaVersion) > 2) throw new Error("Формат резервної копії новіший за цю версію MySpeedDial.");

    // Validate identifiers and relationships before constructing the live state.
    const rawGroups = Array.isArray(data.groups) ? data.groups : defaultGroups();
    if (!rawGroups.length) throw new Error("У резервній копії має бути хоча б одна група.");
    if (rawGroups.length > 100) throw new Error("У файлі забагато груп (максимум 100).");
    const groups = [];
    const groupIds = new Set();
    const groupNames = new Set();
    rawGroups.forEach((group, index) => {
      if (!group || typeof group !== "object") throw new Error("Одна з груп має некоректний формат.");
      const name = String(group.name || "").trim().slice(0, 40);
      if (!name) throw new Error("Назва однієї з груп порожня.");
      const normalizedName = name.toLocaleLowerCase();
      if (groupNames.has(normalizedName)) throw new Error("Назви груп і підгруп мають бути унікальними.");
      groupNames.add(normalizedName);
      const id = String(group.id || "group-" + index).trim();
      if (!id || groupIds.has(id)) throw new Error("У резервній копії знайдено порожній або повторюваний ID групи.");
      groupIds.add(id);
      groups.push({ id, name, parentId: null });
    });
    // Resolve parent links after collecting all IDs, independent of JSON order.
    rawGroups.forEach((rawGroup, index) => {
      const parentId = rawGroup.parentId ? String(rawGroup.parentId) : null;
      if (!parentId) return;
      const parentIndex = groups.findIndex(candidate => candidate.id === parentId);
      if (parentIndex < 0 || parentIndex === index) throw new Error("У резервній копії знайдено некоректне посилання на батьківську групу.");
      if (rawGroups[parentIndex].parentId) throw new Error("Підтримується лише один рівень вкладеності груп.");
      groups[index].parentId = parentId;
    });
    const rawBookmarks = Array.isArray(data.bookmarks) ? data.bookmarks : [];
    if (rawBookmarks.length > 1000) throw new Error("У файлі забагато плиток (максимум 1000).");
    const bookmarkIds = new Set();
    const bookmarks = rawBookmarks.map((item, index) => {
      if (!item || typeof item !== "object" || !String(item.title || "").trim() || !isHttpUrl(item.url)) {
        throw new Error("Одна з плиток має некоректну назву або адресу сайту.");
      }
      const oldGroupName = item.group;
      let groupId = item.groupId;
      if (!groups.some(group => group.id === groupId)) {
        const byName = groups.find(group => group.name === oldGroupName);
        groupId = byName ? byName.id : groups[0].id;
      }
      if (!isHttpUrl(item.imageUrl || "", true)) throw new Error("Одна з мініатюр має некоректне посилання. Дозволені лише HTTP та HTTPS.");
      const id = String(item.id || "bookmark-" + index + "-" + makeId()).trim();
      if (!id || bookmarkIds.has(id)) throw new Error("У резервній копії знайдено порожній або повторюваний ID плитки.");
      bookmarkIds.add(id);
      return {
        id,
        title: String(item.title).trim().slice(0, 80),
        url: new URL(item.url).href,
        imageUrl: item.imageUrl ? new URL(item.imageUrl).href : "",
        note: String(item.note || "").trim().slice(0, 500),
        groupId
      };
    });

    const incomingSettings = data.settings && typeof data.settings === "object" ? data.settings : {};
    const settings = { ...DEFAULT_SETTINGS };
    ["theme", "backgroundColor", "accentColor", "backgroundImage", "tileWidth", "columns", "tileGap", "tileRadius", "pageWidth", "tileRatio", "tileBackgroundColor", "tileBackgroundOpacity", "reflection", "showTileTitles", "tileTitleColor", "tileTitleOpacity", "reflectionDistance", "reflectionOpacity"].forEach(key => {
      if (Object.prototype.hasOwnProperty.call(incomingSettings, key)) settings[key] = incomingSettings[key];
    });
    settings.theme = settings.theme === "light" ? "light" : "dark";
    settings.backgroundColor = /^#[0-9a-f]{6}$/i.test(settings.backgroundColor) ? settings.backgroundColor : DEFAULT_SETTINGS.backgroundColor;
    settings.accentColor = /^#[0-9a-f]{6}$/i.test(settings.accentColor) ? settings.accentColor : DEFAULT_SETTINGS.accentColor;
    settings.backgroundImage = isHttpUrl(settings.backgroundImage || "", true) ? (settings.backgroundImage || "") : "";
    settings.tileWidth = clampNumber(settings.tileWidth, 120, 360, DEFAULT_SETTINGS.tileWidth);
    const requestedColumns = Number(settings.columns);
    settings.columns = requestedColumns === 0 ? 0 : clampNumber(requestedColumns, 5, 10, 0);
    settings.tileGap = clampNumber(settings.tileGap, 8, 60, DEFAULT_SETTINGS.tileGap);
    settings.tileRadius = clampNumber(settings.tileRadius, 0, 40, DEFAULT_SETTINGS.tileRadius);
    settings.pageWidth = clampNumber(settings.pageWidth, 600, 2200, DEFAULT_SETTINGS.pageWidth);
    settings.tileRatio = [0.85,1,1.15,1.4].includes(Number(settings.tileRatio)) ? Number(settings.tileRatio) : DEFAULT_SETTINGS.tileRatio;
    settings.tileBackgroundColor = /^#[0-9a-f]{6}$/i.test(settings.tileBackgroundColor) ? settings.tileBackgroundColor : DEFAULT_SETTINGS.tileBackgroundColor;
    settings.tileBackgroundOpacity = clampNumber(settings.tileBackgroundOpacity, 0, 100, DEFAULT_SETTINGS.tileBackgroundOpacity);
    settings.reflection = Boolean(settings.reflection);
    settings.reflectionDistance = clampNumber(settings.reflectionDistance, 0, 30, DEFAULT_SETTINGS.reflectionDistance);
    settings.reflectionOpacity = clampNumber(settings.reflectionOpacity, 0, 100, DEFAULT_SETTINGS.reflectionOpacity);
    settings.showTileTitles = settings.showTileTitles !== false;
    settings.tileTitleColor = /^#[0-9a-f]{6}$/i.test(settings.tileTitleColor) ? settings.tileTitleColor : DEFAULT_SETTINGS.tileTitleColor;
    settings.tileTitleOpacity = clampNumber(settings.tileTitleOpacity, 0, 100, DEFAULT_SETTINGS.tileTitleOpacity);

    const activeGroup = data.activeGroup === "all" || groups.some(group => group.id === data.activeGroup)
      ? data.activeGroup : "all";
    return { schemaVersion: 2, groups, bookmarks, settings, activeGroup };
  }

  function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
  }

  let state = loadState();
  let editingBookmarkId = null;
  let contextBookmarkId = null;
  let draggedBookmarkId = null;
  let dragPlaceholder = null;
  let dragHint = null;
  let groupHoverTimer = null;
  let settingsDraft = null;
  let hasRendered = false;
  let lastRenderedGroup = null;

  const $ = id => document.getElementById(id);
  const groupsElement = $("groups");
  const subgroupsElement = $("subgroups");
  const bookmarksElement = $("bookmarks");
  const emptyState = $("emptyState");
  const bookmarkModal = $("bookmarkModal");
  const settingsModal = $("settingsModal");
  const bookmarkForm = $("bookmarkForm");
  const contextMenu = $("contextMenu");
  const groupContextMenu = $("groupContextMenu");

  function persist(nextState = state, allowRecovery = false) {
    if (storageRecoveryRequired && !allowRecovery) {
      if (!storageWarningShown) {
        alert("Збережені дані не вдалося прочитати. Щоб не перезаписати їх автоматично, збереження призупинено. Імпортуй справну резервну копію в розділі «Налаштування → Імпорт / експорт».");
        storageWarningShown = true;
      }
      return false;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      storageRecoveryRequired = false;
      storageWarningShown = false;
      return true;
    } catch (error) {
      console.error("Не вдалося зберегти дані MySpeedDial:", error);
      if (!storageWarningShown) {
        alert("Не вдалося зберегти зміни у сховищі браузера. Перевір доступний обсяг пам’яті та експортуй резервну копію.");
        storageWarningShown = true;
      }
      return false;
    }
  }

  // Keep the existing one-time demo data behavior. Guard storage access so
  // restricted browser storage cannot prevent the application from starting.
  try {
    if (localStorage.getItem("mySpeedDialWorkDemoTiles_v1") !== "done") {
    const workGroup = state.groups.find(group => group.id === "work" || group.name === "Робота");
    if (workGroup) {
      const demoTiles = [["test-work-01","Google Workspace","https://workspace.google.com/","photo-1498050108023-c5249f4df085"],["test-work-02","Notion","https://www.notion.so/","photo-1497366754035-f200968a6e72"],["test-work-03","Trello","https://trello.com/","photo-1524758631624-e2822e304c36"],["test-work-04","Slack","https://slack.com/","photo-1521737711867-e3b97375f902"],["test-work-05","Zoom","https://zoom.us/","photo-1497366216548-37526070297c"],["test-work-06","GitHub","https://github.com/","photo-1519389950473-47ba0277781c"],["test-work-07","Stack Overflow","https://stackoverflow.com/","photo-1516321318423-f06f85e504b3"],["test-work-08","MDN Web Docs","https://developer.mozilla.org/","photo-1553877522-43269d4ea984"],["test-work-09","Visual Studio Code","https://code.visualstudio.com/","photo-1531482615713-2afd69097998"],["test-work-10","Figma","https://www.figma.com/","photo-1556761175-b413da4baf72"],["test-work-11","ChatGPT","https://chatgpt.com/","photo-1522202176988-66273c2fd55f"],["test-work-12","Gmail","https://mail.google.com/","photo-1497366811353-6870744d04b2"],["test-work-13","Google Drive","https://drive.google.com/","photo-1522071820081-009f0129c71c"],["test-work-14","Google Calendar","https://calendar.google.com/","photo-1504384308090-c894fdcc538d"],["test-work-15","YouTube","https://www.youtube.com/","photo-1492619375914-88005aa9e8fb"],["test-work-16","Unsplash","https://unsplash.com/","photo-1470770841072-f978cf4d019e"],["test-work-17","Wikipedia","https://www.wikipedia.org/","photo-1455390582262-044cdead277a"],["test-work-18","LinkedIn","https://www.linkedin.com/","photo-1521737604893-d14cc237f11d"],["test-work-19","Jira","https://www.atlassian.com/software/jira","photo-1552664730-d307ca884978"],["test-work-20","Dropbox","https://www.dropbox.com/","photo-1486406146926-c627a92ad1ab"]].map(([id, title, url, photo]) => ({
        id,
        title,
        url,
        imageUrl: "https://images.unsplash.com/" + photo + "?auto=format&fit=crop&w=900&q=80",
        groupId: workGroup.id
      }));
      const existingIds = new Set(state.bookmarks.map(bookmark => bookmark.id));
      demoTiles.forEach(tile => {
        if (!existingIds.has(tile.id)) state.bookmarks.push(tile);
      });
      persist();
    }
      localStorage.setItem("mySpeedDialWorkDemoTiles_v1", "done");
    }
  } catch (error) {
    console.warn("Не вдалося перевірити маркер демонстраційних плиток:", error);
  }

  function updateEffectiveTileColumns() {
    const width = bookmarksElement.clientWidth;
    const tileWidth = state.settings.tileWidth;
    const gap = state.settings.tileGap;
    if (!width || !tileWidth) return;

    // Keep tile width fixed. Only reduce the requested column count when the
    // available container width cannot fit that many tiles.
    const maxFit = Math.max(1, Math.floor((width + gap) / (tileWidth + gap)));
    const requested = Number(state.settings.columns) || maxFit;
    const effective = Math.max(1, Math.min(requested, maxFit));
    bookmarksElement.style.setProperty("--effective-tile-columns", String(effective));
  }

  function applySettings(settings) {
    const root = document.documentElement;
    root.style.setProperty("--tile-width", settings.tileWidth + "px");
    root.style.setProperty("--tile-gap", settings.tileGap + "px");
    root.style.setProperty("--tile-radius", settings.tileRadius + "px");
    root.style.setProperty("--tile-ratio", String(settings.tileRatio));
    const tileBackgroundHex = settings.tileBackgroundColor || DEFAULT_SETTINGS.tileBackgroundColor;
    const tileBackgroundRgb = [1, 3, 5].map(index => parseInt(tileBackgroundHex.slice(index, index + 2), 16)).join(", ");
    root.style.setProperty("--tile-background-rgb", tileBackgroundRgb);
    root.style.setProperty("--tile-background-opacity", String(Number(settings.tileBackgroundOpacity) / 100));
    const titleHex = settings.tileTitleColor || DEFAULT_SETTINGS.tileTitleColor;
    const titleRgb = [1, 3, 5].map(index => parseInt(titleHex.slice(index, index + 2), 16)).join(", ");
    root.style.setProperty("--tile-title-color", "rgba(" + titleRgb + ", " + (Number(settings.tileTitleOpacity) / 100) + ")");
    root.style.setProperty("--reflection-distance", settings.reflectionDistance + "px");
    const reflectionStrength = Number(settings.reflectionOpacity) / 100;
    root.style.setProperty("--reflection-alpha-1", String(0.12 * reflectionStrength));
    root.style.setProperty("--reflection-alpha-2", String(0.30 * reflectionStrength));
    root.style.setProperty("--reflection-alpha-3", String(0.62 * reflectionStrength));
    root.style.setProperty("--reflection-alpha-4", String(0.88 * reflectionStrength));
    root.style.setProperty("--accent", settings.accentColor);
    document.body.style.backgroundColor = settings.backgroundColor;
    document.body.style.backgroundImage = settings.backgroundImage
      ? "linear-gradient(rgba(10,14,25,.48), rgba(10,14,25,.48)), url(" + JSON.stringify(settings.backgroundImage) + ")"
      : "";
    document.body.classList.toggle("theme-light", settings.theme === "light");
    document.body.classList.toggle("reflection-enabled", settings.reflection);
    updateEffectiveTileColumns();
  }

  window.addEventListener("resize", updateEffectiveTileColumns);

  function render() {
    const groupChanged = hasRendered && lastRenderedGroup !== state.activeGroup;
    const previousTileRects = new Map();

    if (hasRendered && !groupChanged) {
      bookmarksElement.querySelectorAll(".bookmark[data-bookmark-id]").forEach(tile => {
        previousTileRects.set(tile.dataset.bookmarkId, tile.getBoundingClientRect());
      });
    }

    applySettings(state.settings);
    renderGroups();
    renderBookmarks(groupChanged);
    renderGroupSelect();

    if (previousTileRects.size) animateTileReflow(previousTileRects);
    lastRenderedGroup = state.activeGroup;
    hasRendered = true;
  }

  function animateTileReflow(previousRects) {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    bookmarksElement.querySelectorAll(".bookmark[data-bookmark-id]").forEach(tile => {
      const previous = previousRects.get(tile.dataset.bookmarkId);
      if (!previous) return;
      const current = tile.getBoundingClientRect();
      const dx = previous.left - current.left;
      const dy = previous.top - current.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

      tile.animate(
        [{ transform: "translate(" + dx + "px, " + dy + "px)" }, { transform: "translate(0, 0)" }],
        { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" }
      );
    });
  }

  function renderGroups() {
    groupsElement.replaceChildren();
    if (state.groups.some(group => !group.parentId)) {
      groupsElement.appendChild(makeGroupButton("all", "Усі"));
      state.groups.filter(group => !group.parentId).forEach(group => {
        groupsElement.appendChild(makeGroupButton(group.id, group.name));
      });
    }

    const selected = state.groups.find(group => group.id === state.activeGroup);
    const parent = selected && selected.parentId ? state.groups.find(group => group.id === selected.parentId) : selected;
    const childGroups = parent ? state.groups.filter(group => group.parentId === parent.id) : [];
    subgroupsElement.replaceChildren();
    subgroupsElement.hidden = childGroups.length === 0;
    childGroups.forEach(group => subgroupsElement.appendChild(makeGroupButton(group.id, group.name)));
  }
  function showDragHint(message) {
    if (!dragHint) {
      dragHint = document.createElement("div");
      dragHint.className = "drag-hint";
      dragHint.setAttribute("role", "status");
      document.body.appendChild(dragHint);
    }
    dragHint.textContent = message;
    dragHint.classList.add("visible");
  }

  function hideDragHint() {
    if (dragHint) dragHint.classList.remove("visible");
  }

  function clearDragState() {
    if (groupHoverTimer) {
      clearTimeout(groupHoverTimer);
      groupHoverTimer = null;
    }
    draggedBookmarkId = null;
    if (dragPlaceholder) {
      dragPlaceholder.remove();
      dragPlaceholder = null;
    }
    document.querySelectorAll(".bookmark, .group-tab").forEach(element => {
      element.classList.remove("dragging", "drag-source-hidden", "drop-before", "drop-after", "drag-target");
    });
    hideDragHint();
  }

  function makeGroupButton(id, name) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "group-tab" + (state.activeGroup === id ? " active" : "");
    button.textContent = name;
    button.dataset.groupId = id;
    button.addEventListener("contextmenu", event => { if (id === "all") return; event.preventDefault(); showGroupContextMenu(id, event.clientX, event.clientY); });
    button.addEventListener("click", () => {
      state.activeGroup = id;
      persist();
      render();
    });
    button.addEventListener("dragover", event => {
      if (!draggedBookmarkId || id === "all") return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      button.classList.add("drag-target");
      showDragHint("Перенести плитку до групи «" + name + "»");
    });
    button.addEventListener("dragleave", event => {
      if (!button.contains(event.relatedTarget)) button.classList.remove("drag-target");
    });
    button.addEventListener("drop", event => {
      if (!draggedBookmarkId || id === "all") return;
      event.preventDefault();
      const bookmark = state.bookmarks.find(item => item.id === draggedBookmarkId);
      if (bookmark) {
        bookmark.groupId = id;
        state.activeGroup = id;
        persist();
        clearDragState();
        render();
      }
    });
    return button;
  }



  function showGroupContextMenu(groupId, x, y) {
    const group = state.groups.find(item => item.id === groupId);
    if (!group) return;
    groupContextMenu.replaceChildren();

    // A new top-level group can be created from a root group's context menu only.
    if (!group.parentId) {
      const createGroupButton = document.createElement("button");
      createGroupButton.type = "button";
      createGroupButton.textContent = "＋ Додати нову групу";
      createGroupButton.addEventListener("click", () => {
        hideGroupContextMenu();
        createGroup();
      });
      groupContextMenu.appendChild(createGroupButton);

      // Subgroups are only available under root groups (one nesting level).
      const createSubgroupButton = document.createElement("button");
      createSubgroupButton.type = "button";
      createSubgroupButton.textContent = "＋ Додати підгрупу";
      createSubgroupButton.addEventListener("click", () => {
        hideGroupContextMenu();
        createSubgroup(groupId);
      });
      groupContextMenu.appendChild(createSubgroupButton);
    }

    const rename = document.createElement("button");
    rename.type = "button";
    rename.textContent = "✎ Перейменувати";
    rename.addEventListener("click", () => { hideGroupContextMenu(); renameGroup(groupId); });
    groupContextMenu.appendChild(rename);

    const open = document.createElement("button");
    open.type = "button";
    open.textContent = "↗ Відкрити всі сайти";
    open.addEventListener("click", () => {
      hideGroupContextMenu();
      if (group.parentId) openSubgroupSites(groupId);
      else openGroupSites(groupId);
    });
    groupContextMenu.appendChild(open);

    const divider = document.createElement("div");
    divider.className = "context-divider";
    groupContextMenu.appendChild(divider);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "danger";
    remove.textContent = "× Видалити";
    remove.addEventListener("click", () => { hideGroupContextMenu(); deleteGroup(groupId); });
    groupContextMenu.appendChild(remove);

    groupContextMenu.hidden = false;
    groupContextMenu.classList.add("visible");
    groupContextMenu.style.left = Math.max(8, Math.min(x, window.innerWidth - 230)) + "px";
    groupContextMenu.style.top = Math.max(8, Math.min(y, window.innerHeight - groupContextMenu.offsetHeight - 8)) + "px";
  }
  function hideGroupContextMenu() { groupContextMenu.hidden = true; groupContextMenu.classList.remove("visible"); }
  document.addEventListener("click", event => { if (!groupContextMenu.contains(event.target)) hideGroupContextMenu(); });
  document.addEventListener("keydown", event => { if (event.key === "Escape") hideGroupContextMenu(); });
  window.addEventListener("resize", hideGroupContextMenu);
  window.addEventListener("scroll", hideGroupContextMenu, true);
  function openGroupSites(groupId) {
    const group = state.groups.find(item => item.id === groupId);
    if (!group) return;
    const childIds = state.groups.filter(item => item.parentId === groupId).map(item => item.id);
    const allowed = new Set([groupId, ...childIds]);
    openSites(state.bookmarks.filter(item => allowed.has(item.groupId)), "групі «" + group.name + "»");
  }

  function openSubgroupSites(groupId) {
    const group = state.groups.find(item => item.id === groupId);
    if (!group) return;
    openSites(state.bookmarks.filter(item => item.groupId === groupId), "підгрупі «" + group.name + "»");
  }

  function openSites(sites, label) {
    if (!sites.length) { alert("У " + label + " поки немає сайтів."); return; }
    if (sites.length > 5 && !confirm("Відкрити " + sites.length + " вкладок із сайтами в " + label + "?")) return;

    // Give every destination its own window target. Keep the calls synchronous
    // inside the original click handler so the browser can associate them with
    // the user's gesture and report any popup-blocked tabs.
    let openedCount = 0;
    sites.forEach((site, index) => {
      const tab = window.open(site.url, "_blank");
      if (tab) {
        openedCount += 1;
        try { tab.opener = null; } catch (_) {}
      }
    });

    if (openedCount < sites.length) {
      const blockedCount = sites.length - openedCount;
      alert(
        "Браузер дозволив відкрити " + openedCount + " із " + sites.length +
        " вкладок. Решту (" + blockedCount + ") заблокував захист від спливаючих вікон. " +
        "Дозвольте спливаючі вікна для MySpeedDial у налаштуваннях Chrome і повторіть дію."
      );
    }
  }

  function createSubgroup(parentId) {
    const parent = state.groups.find(group => group.id === parentId && !group.parentId);
    if (!parent) return;
    const value = prompt("Назва нової підгрупи для «" + parent.name + "»:");
    if (value === null) return;
    const name = value.trim().slice(0, 40);
    if (!name) { alert("Назва підгрупи не може бути порожньою."); return; }
    if (state.groups.some(group => group.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      alert("Група або підгрупа з такою назвою вже існує."); return;
    }
    const subgroup = { id: makeId(), name, parentId };
    state.groups.push(subgroup);
    state.activeGroup = subgroup.id;
    persist();
    render();
  }

  function renderBookmarks(animateGroupChange = false) {
    bookmarksElement.replaceChildren();
    const visible = state.bookmarks.filter(item => state.activeGroup === "all" || item.groupId === state.activeGroup);
    visible.forEach((item, index) => {
      const tile = document.createElement("article");
      tile.className = "bookmark" + (item.imageUrl ? "" : " no-image") + (state.settings.showTileTitles ? "" : " no-title") + (animateGroupChange ? " group-enter" : "");
      if (animateGroupChange) tile.style.setProperty("--enter-index", String(index));
      tile.draggable = true;
      tile.dataset.bookmarkId = item.id;

      const link = document.createElement("a");
      link.className = "bookmark-link";
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.setAttribute("aria-label", item.title);

      if (item.imageUrl) {
        const image = document.createElement("img");
        image.className = "bookmark-thumbnail";
        image.src = item.imageUrl;
        image.alt = item.title;
        image.loading = "lazy";
        image.onerror = () => { image.remove(); tile.classList.add("no-image"); };
        link.appendChild(image);
      }
      const overlay = document.createElement("div");
      overlay.className = "bookmark-overlay";
      const title = document.createElement("div");
      title.className = "bookmark-title";
      title.textContent = item.title;
      const hoverInfo = document.createElement("div");
      hoverInfo.className = "bookmark-hover-info";
      const hoverTitle = document.createElement("span");
      hoverTitle.className = "bookmark-hover-title";
      hoverTitle.textContent = item.title;
      const hoverUrl = document.createElement("span");
      hoverUrl.className = "bookmark-hover-url";
      hoverUrl.textContent = item.url;
      hoverInfo.append(hoverTitle, hoverUrl);
      if (item.note) {
        const hoverNote = document.createElement("span");
        hoverNote.className = "bookmark-hover-note";
        hoverNote.textContent = item.note;
        hoverInfo.appendChild(hoverNote);
      }
      link.append(overlay, title);
      tile.appendChild(hoverInfo);
      tile.appendChild(link);

      tile.addEventListener("contextmenu", event => {
        event.preventDefault();
        showContextMenu(event.clientX, event.clientY, item.id);
      });

      tile.addEventListener("dragstart", event => {
        draggedBookmarkId = item.id;
        tile.classList.add("dragging");
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", item.id);
        if (event.dataTransfer.setDragImage) {
          const rect = tile.getBoundingClientRect();
          event.dataTransfer.setDragImage(tile, Math.max(0, event.clientX - rect.left), Math.max(0, event.clientY - rect.top));
        }
        dragPlaceholder = document.createElement("div");
        dragPlaceholder.className = "drop-placeholder";
        dragPlaceholder.setAttribute("aria-hidden", "true");
        tile.after(dragPlaceholder);
        tile.classList.add("drag-source-hidden");
        showDragHint("Перетягни плитку між іншими — місце вставлення буде позначено");
      });

      tile.addEventListener("dragend", clearDragState);

      tile.addEventListener("dragover", event => {
        if (!draggedBookmarkId || draggedBookmarkId === item.id || !dragPlaceholder) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const rect = tile.getBoundingClientRect();
        const after = event.clientX > rect.left + rect.width / 2;
        tile.classList.toggle("drop-before", !after);
        tile.classList.toggle("drop-after", after);
        const source = state.bookmarks.find(bookmark => bookmark.id === draggedBookmarkId);
        const relation = after ? "Після" : "Перед";
        showDragHint(source ? "«" + source.title + "» → " + relation.toLocaleLowerCase("uk") + " «" + item.title + "»" : relation + " «" + item.title + "»");
        const desiredSibling = after ? tile.nextSibling : tile;
        if (dragPlaceholder !== desiredSibling) {
          const previousRects = new Map();
          bookmarksElement.querySelectorAll(".bookmark:not(.drag-source-hidden)").forEach(other => {
            previousRects.set(other, other.getBoundingClientRect());
          });
          bookmarksElement.insertBefore(dragPlaceholder, desiredSibling);
          previousRects.forEach((previousRect, other) => {
            const nextRect = other.getBoundingClientRect();
            const dx = previousRect.left - nextRect.left;
            const dy = previousRect.top - nextRect.top;
            if (dx || dy) {
              other.animate(
                [{ transform: "translate(" + dx + "px, " + dy + "px)" }, { transform: "translate(0, 0)" }],
                { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" }
              );
            }
          });
        }
        bookmarksElement.querySelectorAll(".bookmark").forEach(other => {
          if (other !== tile) other.classList.remove("drop-before", "drop-after");
        });
      });

      tile.addEventListener("dragleave", event => {
        if (!tile.contains(event.relatedTarget)) tile.classList.remove("drop-before", "drop-after");
      });

      tile.addEventListener("drop", event => {
        if (!draggedBookmarkId || draggedBookmarkId === item.id) return;
        event.preventDefault();
        const after = tile.classList.contains("drop-after");
        reorderBookmarks(draggedBookmarkId, item.id, after);
        clearDragState();
      });
      bookmarksElement.appendChild(tile);
    });

    const add = document.createElement("button");
    add.type = "button";
    add.className = "add-tile";
    add.textContent = "+";
    add.title = "Додати плитку";
    add.setAttribute("aria-label", "Додати плитку");
    add.addEventListener("click", () => openBookmarkModal());
    bookmarksElement.appendChild(add);
    emptyState.hidden = visible.length !== 0;
  }

  function reorderBookmarks(sourceId, targetId, after = false) {
    if (!sourceId || sourceId === targetId) return;
    const sourceIndex = state.bookmarks.findIndex(item => item.id === sourceId);
    const targetIndex = state.bookmarks.findIndex(item => item.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;

    const source = state.bookmarks[sourceIndex];
    const target = state.bookmarks[targetIndex];
    source.groupId = target.groupId;
    state.bookmarks.splice(sourceIndex, 1);

    const newTargetIndex = state.bookmarks.findIndex(item => item.id === targetId);
    state.bookmarks.splice(newTargetIndex + (after ? 1 : 0), 0, source);
    persist();
    render();
  }

  function renderGroupSelect(selectedId) {
    const select = $("bookmarkGroup");
    const previous = selectedId || select.value;
    select.replaceChildren();
    state.groups.forEach(group => {
      const option = document.createElement("option");
      option.value = group.id;
      option.textContent = group.name;
      select.appendChild(option);
    });
    if (state.groups.some(group => group.id === previous)) select.value = previous;
    else select.value = state.groups[0].id;
  }

  let activeModal = null;
  let modalReturnFocus = null;
  function getModalFocusableElements(modal) {
    return Array.from(modal.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
      .filter(element => element.getClientRects().length > 0);
  }
  function openModal(element) {
    modalReturnFocus = document.activeElement;
    activeModal = element;
    element.classList.add("visible");
    element.setAttribute("aria-hidden", "false");
    const focusable = getModalFocusableElements(element);
    if (focusable.length) focusable[0].focus();
  }
  function closeModal(element) {
    if (!element || !element.classList.contains("visible")) return;
    element.classList.remove("visible");
    element.setAttribute("aria-hidden", "true");
    if (activeModal === element) {
      activeModal = null;
      if (modalReturnFocus && typeof modalReturnFocus.focus === "function") modalReturnFocus.focus();
      modalReturnFocus = null;
    }
  }
  document.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => closeModal($(button.dataset.close))));
  [bookmarkModal, settingsModal].forEach(modal => modal.addEventListener("click", event => {
    if (event.target === modal) closeModal(modal);
  }));

  function openBookmarkModal(bookmark = null) {
    bookmarkForm.reset();
    editingBookmarkId = bookmark ? bookmark.id : null;
    $("bookmarkModalTitle").textContent = bookmark ? "Редагування плитки" : "Нова плитка";
    $("bookmarkTitle").value = bookmark ? bookmark.title : "";
    $("bookmarkUrl").value = bookmark ? bookmark.url : "";
    $("bookmarkImage").value = bookmark ? bookmark.imageUrl : "";
    $("bookmarkNote").value = bookmark ? (bookmark.note || "") : "";
    const defaultGroup = state.activeGroup !== "all" ? state.activeGroup : state.groups[0].id;
    renderGroupSelect(bookmark ? bookmark.groupId : defaultGroup);
    updateBookmarkPreview();
    closeContextMenu();
    openModal(bookmarkModal);
    $("bookmarkTitle").focus();
  }

  function updateBookmarkPreview() {
    $("previewTitle").textContent = $("bookmarkTitle").value.trim() || "Назва сайту";
    const imageUrl = $("bookmarkImage").value.trim();
    const image = $("previewImage");
    image.style.display = "none";
    image.removeAttribute("src");
    if (isHttpUrl(imageUrl)) {
      image.onload = () => { image.style.display = "block"; };
      image.onerror = () => { image.style.display = "none"; };
      image.src = imageUrl;
    }
  }
  $("bookmarkTitle").addEventListener("input", updateBookmarkPreview);
  $("bookmarkImage").addEventListener("input", updateBookmarkPreview);

  bookmarkForm.addEventListener("submit", event => {
    event.preventDefault();
    const title = $("bookmarkTitle").value.trim();
    const url = $("bookmarkUrl").value.trim();
    const imageUrl = $("bookmarkImage").value.trim();
    const note = $("bookmarkNote").value.trim().slice(0, 500);
    if (!title || !isHttpUrl(url) || !isHttpUrl(imageUrl, true)) {
      alert("Перевір назву, адресу сайту та посилання на мініатюру. Дозволені адреси HTTP та HTTPS.");
      return;
    }
    const bookmarkData = { title, url: new URL(url).href, imageUrl: imageUrl ? new URL(imageUrl).href : "", note, groupId: $("bookmarkGroup").value };
    if (editingBookmarkId) {
      const item = state.bookmarks.find(bookmark => bookmark.id === editingBookmarkId);
      if (item) Object.assign(item, bookmarkData);
    } else {
      state.bookmarks.push({ id: makeId(), ...bookmarkData });
    }
    persist();
    closeModal(bookmarkModal);
    render();
  });

  function showContextMenu(x, y, id) {
    contextBookmarkId = id;
    contextMenu.classList.add("visible");
    const left = Math.min(x, window.innerWidth - contextMenu.offsetWidth - 8);
    const top = Math.min(y, window.innerHeight - contextMenu.offsetHeight - 8);
    contextMenu.style.left = Math.max(8, left) + "px";
    contextMenu.style.top = Math.max(8, top) + "px";
  }
  function closeContextMenu() { contextMenu.classList.remove("visible"); contextBookmarkId = null; }
  contextMenu.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");
    if (!button || !contextBookmarkId) return;
    const item = state.bookmarks.find(bookmark => bookmark.id === contextBookmarkId);
    const action = button.dataset.action;
    closeContextMenu();
    if (!item) return;
    if (action === "edit") openBookmarkModal(item);
    if (action === "open") window.open(item.url, "_blank", "noopener,noreferrer");
    if (action === "delete" && confirm("Видалити плитку «" + item.title + "»?")) {
      state.bookmarks = state.bookmarks.filter(bookmark => bookmark.id !== item.id);
      persist();
      render();
    }
  });
  document.addEventListener("click", event => {
    if (!event.target.closest("#contextMenu")) closeContextMenu();
  });
  window.addEventListener("scroll", closeContextMenu, true);
  window.addEventListener("resize", closeContextMenu);

  // SETTINGS: values are edited in a draft and applied only after Save.
  const settingFields = {
    theme: "themeSelect", backgroundColor: "backgroundColor", accentColor: "accentColor",
    backgroundImage: "backgroundImage", tileWidth: "tileWidth", columns: "columns",
    tileTitleColor: "tileTitleColor", tileTitleOpacity: "tileTitleOpacity",
    tileGap: "tileGap", tileRadius: "tileRadius",
    tileRatio: "tileRatio", tileBackgroundColor: "tileBackgroundColor", tileBackgroundOpacity: "tileBackgroundOpacity",
    reflection: "reflection", reflectionDistance: "reflectionDistance",
    reflectionOpacity: "reflectionOpacity", showTileTitles: "showTileTitles"
  };

  function readSettingsForm() {
    const result = {};
    Object.keys(settingFields).forEach(key => {
      const element = $(settingFields[key]);
      result[key] = element.type === "checkbox" ? element.checked : element.value;
    });
    ["tileWidth", "columns", "tileGap", "tileRadius", "tileRatio", "tileBackgroundOpacity", "tileTitleOpacity", "reflectionDistance", "reflectionOpacity"].forEach(key => {
      result[key] = Number(result[key]);
    });
    return result;
  }

  function fillSettingsForm(settings) {
    Object.keys(settingFields).forEach(key => {
      const element = $(settingFields[key]);
      if (element.type === "checkbox") element.checked = Boolean(settings[key]);
      else element.value = settings[key];
    });
  }

  function openSettings() {
    settingsDraft = JSON.parse(JSON.stringify(state.settings));
    fillSettingsForm(settingsDraft);
    showSettingsTab("appearance");
    openModal(settingsModal);
  }
  $("settingsButton").addEventListener("click", openSettings);
  $("settingsForm").addEventListener("submit", event => {
    event.preventDefault();
    const settings = readSettingsForm();
    if (!isHttpUrl(settings.backgroundImage, true)) {
      alert("Посилання на фонове зображення має починатися з http:// або https://.");
      return;
    }
    try {
      const normalized = normalizeImportedState({ groups: state.groups, bookmarks: state.bookmarks, settings, activeGroup: state.activeGroup });
      state.settings = normalized.settings;
      persist();
      render();
      closeModal(settingsModal);
    } catch (error) {
      alert(error.message);
    }
  });

  function showSettingsTab(tabName) {
    document.querySelectorAll(".settings-tab").forEach(button => button.classList.toggle("active", button.dataset.tab === tabName));
    document.querySelectorAll(".settings-panel").forEach(panel => panel.classList.toggle("active", panel.dataset.panel === tabName));
  }
  document.querySelectorAll(".settings-tab").forEach(button => button.addEventListener("click", () => showSettingsTab(button.dataset.tab)));

  function renameGroup(groupId) {
    const group = state.groups.find(item => item.id === groupId);
    if (!group) return;
    const nextName = prompt("Нова назва " + (group.parentId ? "підгрупи" : "групи") + ":", group.name);
    if (nextName === null) return;
    const cleanName = nextName.trim().slice(0, 40);
    if (!cleanName) { alert("Назва не може бути порожньою."); return; }
    if (state.groups.some(item => item.id !== group.id && item.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
      alert("Група або підгрупа з такою назвою вже існує."); return;
    }
    group.name = cleanName;
    persist();
    render();
  }

  function deleteGroup(groupId) {
    const group = state.groups.find(item => item.id === groupId);
    if (!group) return;
    if (group.parentId) {
      const parent = state.groups.find(item => item.id === group.parentId);
      if (!parent || !confirm("Видалити підгрупу «" + group.name + "»? Її сайти буде перенесено до «" + parent.name + "».")) return;
      state.bookmarks.forEach(bookmark => { if (bookmark.groupId === group.id) bookmark.groupId = parent.id; });
      state.groups = state.groups.filter(item => item.id !== group.id);
      if (state.activeGroup === group.id) state.activeGroup = parent.id;
    } else {
      const destination = state.groups.find(item => !item.parentId && item.id !== group.id);
      if (!destination) {
        alert("Не можна видалити останню групу. Спочатку створи іншу групу.");
        return;
      }
      const childIds = state.groups.filter(item => item.parentId === group.id).map(item => item.id);
      const removedIds = new Set([group.id, ...childIds]);
      if (!confirm("Видалити групу «" + group.name + "» разом із підгрупами? Її сайти буде перенесено до «" + destination.name + "».")) return;
      state.bookmarks.forEach(bookmark => { if (removedIds.has(bookmark.groupId)) bookmark.groupId = destination.id; });
      state.groups = state.groups.filter(item => !removedIds.has(item.id));
      if (removedIds.has(state.activeGroup)) state.activeGroup = destination.id;
    }
    persist();
    render();
  }

  function createGroup() {
    const name = prompt("Назва нової групи:");
    if (name === null) return;
    const cleanName = name.trim().slice(0, 40);
    if (!cleanName) { alert("Назва групи не може бути порожньою."); return; }
    if (state.groups.some(group => group.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
      alert("Група або підгрупа з такою назвою вже існує."); return;
    }
    const group = { id: makeId(), name: cleanName, parentId: null };
    state.groups.push(group);
    state.activeGroup = group.id;
    persist();
    render();
  }
  // BACKUP / RESTORE
  function createBackupText() {
    const backup = {
      app: "MySpeedDial",
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      data: {
        groups: state.groups,
        bookmarks: state.bookmarks,
        settings: state.settings,
        activeGroup: state.activeGroup
      }
    };
    return JSON.stringify(backup, null, 2);
  }

  function exportBackup() {
    const blob = new Blob([createBackupText()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "MySpeedDial-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function copyBackupText() {
    const text = $("importJsonText").value;
    if (!text.trim()) {
      alert("Поле JSON порожнє. Спочатку натисни «Оновити» або встав власний JSON.");
      return;
    }
    try {
      if (!navigator.clipboard || !navigator.clipboard.writeText) {
        throw new Error("Буфер обміну недоступний у цьому браузері.");
      }
      await navigator.clipboard.writeText(text);
      alert("Текст із поля JSON скопійовано в буфер обміну.");
    } catch (error) {
      alert("Не вдалося скопіювати JSON: " + error.message + " Спробуй відкрити сторінку через HTTPS.");
    }
  }

  function refreshBackupText() {
    $("importJsonText").value = createBackupText();
    $("importJsonText").focus();
    $("importJsonText").setSelectionRange(0, 0);
  }

  function applyBackupText(rawText, source = "текст") {
    if (!String(rawText || "").trim()) {
      alert("Поле JSON порожнє. Встав резервну копію або вибери JSON-файл.");
      return;
    }

    try {
      const parsed = JSON.parse(rawText);
      const importedState = normalizeImportedState(parsed);
      const tileCount = importedState.bookmarks.length;
      const groupCount = importedState.groups.length;
      const confirmed = confirm(
        "Імпортувати резервну копію з " + source + "?\n\n" +
        "Груп: " + groupCount + "\n" +
        "Плиток: " + tileCount + "\n\n" +
        "Поточні групи, плитки та налаштування буде замінено."
      );
      if (!confirmed) return;

      if (!persist(importedState, true)) return;
      state = importedState;
      render();
      alert("Імпорт успішно завершено. Відновлено груп: " + groupCount + ", плиток: " + tileCount + ".");
    } catch (error) {
      alert("Не вдалося імпортувати резервну копію: " + (error && error.message ? error.message : "невідома помилка"));
    }
  }

  function importBackupFile(file) {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { alert("Файл завеликий. Максимальний розмір резервної копії — 5 МБ."); return; }
    const reader = new FileReader();
    reader.onload = () => applyBackupText(String(reader.result), "файл");
    reader.onerror = () => alert("Не вдалося прочитати вибраний файл.");
    reader.readAsText(file);
  }

  $("exportButton").addEventListener("click", exportBackup);
  $("importButton").addEventListener("click", () => $("importFile").click());
  $("refreshBackupButton").addEventListener("click", refreshBackupText);
  $("copyBackupTextButton").addEventListener("click", copyBackupText);
  $("importJsonButton").addEventListener("click", () => applyBackupText($("importJsonText").value, "текст"));
  $("importFile").addEventListener("change", event => {
    importBackupFile(event.target.files[0]);
    event.target.value = "";
  });

  document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      closeContextMenu();
      closeModal(bookmarkModal);
      closeModal(settingsModal);
      return;
    }
    if (event.key !== "Tab" || !activeModal) return;
    const focusable = getModalFocusableElements(activeModal);
    if (!focusable.length) {
      event.preventDefault();
      activeModal.focus();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || !activeModal.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (document.activeElement === last || !activeModal.contains(document.activeElement))) {
      event.preventDefault();
      first.focus();
    }
  });

  // Save first-run defaults and successful legacy migrations only. If the
  // existing state is unreadable, wait for an explicit valid backup import.
  if (!storageRecoveryRequired) persist();
  else {
    console.warn("MySpeedDial запущено в режимі відновлення без перезапису старих даних.");
    setTimeout(() => {
      if (storageRecoveryRequired) alert("Не вдалося прочитати попередні дані MySpeedDial. Вони залишені без змін. Імпортуй резервну копію, щоб відновити роботу зі збереженням.");
    }, 0);
  }
  render();
})();