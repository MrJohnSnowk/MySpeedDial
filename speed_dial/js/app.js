
const defaultData = [
    {
        id: 1,
        title: "Google",
        url: "https://google.com",
        imageUrl: "https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=800",
        group: "Робота"
    },
    {
        id: 2,
        title: "YouTube",
        url: "https://youtube.com",
        imageUrl: "https://images.unsplash.com/photo-1492619375914-88005aa9e8fb?w=800",
        group: "Розваги"
    },
    {
        id: 3,
        title: "GitHub",
        url: "https://github.com",
        imageUrl: "https://images.unsplash.com/photo-1556075798-4825dfaaf498?w=800",
        group: "Програмування"
    }
];

const groupNames = [
    "Усі",
    "Робота",
    "Програмування",
    "Новини",
    "Розваги"
];

let bookmarks;
let currentGroup = "Усі";
let editingId = null;
let contextBookmarkId = null;

try {
    const saved = localStorage.getItem("mySpeedDial");
    bookmarks = saved === null ? defaultData : JSON.parse(saved);

    if (!Array.isArray(bookmarks)) {
        bookmarks = defaultData;
    }
} catch {
    bookmarks = defaultData;
}

const modal = document.getElementById("bookmarkModal");
const form = document.getElementById("bookmarkForm");
const contextMenu = document.getElementById("contextMenu");

const titleInput = document.getElementById("bookmarkTitle");
const urlInput = document.getElementById("bookmarkUrl");
const imageInput = document.getElementById("bookmarkImage");
const groupInput = document.getElementById("bookmarkGroup");

const previewImage = document.getElementById("previewImage");
const previewTitle = document.getElementById("previewTitle");


// =====================================
// STORAGE
// =====================================

function save() {
    localStorage.setItem("mySpeedDial", JSON.stringify(bookmarks));
}


// =====================================
// GROUPS
// =====================================

function renderGroupOptions() {
    groupInput.replaceChildren();

    groupNames.filter(group => group !== "Усі").forEach(group => {
        const option = document.createElement("option");
        option.value = group;
        option.textContent = group;
        groupInput.appendChild(option);
    });
}

function renderGroups() {
    const container = document.getElementById("groups");
    container.replaceChildren();

    groupNames.forEach(group => {
        const button = document.createElement("button");

        button.className =
            "group" + (currentGroup === group ? " active" : "");

        button.textContent = group;

        button.addEventListener("click", () => {
            currentGroup = group;
            render();
        });

        container.appendChild(button);
    });
}


// =====================================
// BOOKMARKS
// =====================================

function render() {
    renderGroups();

    const container = document.getElementById("bookmarks");
    container.replaceChildren();

    const filtered = bookmarks.filter(item =>
        currentGroup === "Усі" || item.group === currentGroup
    );

    filtered.forEach(item => {
        const tile = document.createElement("div");
        tile.className = "bookmark";

        const link = document.createElement("a");
        link.className = "bookmark-link";
        link.href = item.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";

        if (item.imageUrl) {
            const img = document.createElement("img");

            img.className = "bookmark-thumbnail";
            img.src = item.imageUrl;
            img.alt = item.title;

            img.onerror = () => img.remove();

            link.appendChild(img);
        }

        const overlay = document.createElement("div");
        overlay.className = "bookmark-overlay";

        const title = document.createElement("div");
        title.className = "bookmark-title";
        title.textContent = item.title;

        link.append(overlay, title);
        tile.appendChild(link);

        // Right-click context menu
        tile.addEventListener("contextmenu", event => {
            event.preventDefault();
            showContextMenu(event.clientX, event.clientY, item.id);
        });

        container.appendChild(tile);
    });

    // Add tile
    const add = document.createElement("button");
    add.className = "add";
    add.textContent = "+";
    add.title = "Додати закладку";

    add.addEventListener("click", () => openModal());

    container.appendChild(add);
}


// =====================================
// ADD / EDIT MODAL
// =====================================

function openModal(item = null) {
    form.reset();

    editingId = item ? item.id : null;

    document.getElementById("modalTitle").textContent =
        item ? "Редагування закладки" : "Нова закладка";

    titleInput.value = item?.title || "";
    urlInput.value = item?.url || "";
    imageInput.value = item?.imageUrl || "";

    groupInput.value =
        item?.group ||
        (currentGroup === "Усі" ? "Робота" : currentGroup);

    previewTitle.textContent = titleInput.value || "Назва сайту";

    if (item?.imageUrl) {
        loadPreview(item.imageUrl);
    } else {
        previewImage.style.display = "none";
        previewImage.removeAttribute("src");
    }

    modal.classList.add("visible");
    hideContextMenu();

    titleInput.focus();
}

function closeModal() {
    modal.classList.remove("visible");
    editingId = null;
}

document.getElementById("closeModal")
    .addEventListener("click", closeModal);

document.getElementById("cancelModal")
    .addEventListener("click", closeModal);

modal.addEventListener("click", event => {
    if (event.target === modal) closeModal();
});


// =====================================
// IMAGE PREVIEW
// =====================================

function loadPreview(url) {
    previewImage.style.display = "none";

    previewImage.onload = () => {
        previewImage.style.display = "block";
    };

    previewImage.onerror = () => {
        previewImage.style.display = "none";
    };

    previewImage.src = url;
}

titleInput.addEventListener("input", () => {
    previewTitle.textContent =
        titleInput.value.trim() || "Назва сайту";
});

imageInput.addEventListener("input", () => {
    const url = imageInput.value.trim();

    if (!url) {
        previewImage.style.display = "none";
        previewImage.removeAttribute("src");
        return;
    }

    try {
        const parsed = new URL(url);

        if (!["https:", "http:"].includes(parsed.protocol)) {
            throw new Error("Invalid URL");
        }

        loadPreview(parsed.href);
    } catch {
        previewImage.style.display = "none";
    }
});


// =====================================
// SAVE BOOKMARK
// =====================================

form.addEventListener("submit", event => {
    event.preventDefault();

    const title = titleInput.value.trim();
    const url = urlInput.value.trim();
    const imageUrl = imageInput.value.trim();

    try {
        const site = new URL(url);

        if (!["https:", "http:"].includes(site.protocol) ||
            !site.hostname.includes(".")) {
            throw new Error("Invalid site URL");
        }

        let image = "";

        if (imageUrl) {
            const parsedImage = new URL(imageUrl);

            if (!["https:", "http:"].includes(parsedImage.protocol)) {
                throw new Error("Invalid image URL");
            }

            image = parsedImage.href;
        }

        const bookmarkData = {
            title,
            url: site.href,
            imageUrl: image,
            group: groupInput.value
        };

        if (editingId !== null) {
            const index = bookmarks.findIndex(
                item => item.id === editingId
            );

            if (index !== -1) {
                bookmarks[index] = {
                    ...bookmarks[index],
                    ...bookmarkData
                };
            }
        } else {
            bookmarks.push({
                id: Date.now(),
                ...bookmarkData
            });
        }

        save();
        render();
        closeModal();

    } catch {
        alert("Перевір адресу сайту та посилання на зображення.");
    }
});


// =====================================
// CONTEXT MENU
// =====================================

function showContextMenu(x, y, id) {
    contextBookmarkId = id;

    contextMenu.classList.add("visible");

    const width = contextMenu.offsetWidth;
    const height = contextMenu.offsetHeight;

    const left = Math.min(x, window.innerWidth - width - 8);
    const top = Math.min(y, window.innerHeight - height - 8);

    contextMenu.style.left = Math.max(8, left) + "px";
    contextMenu.style.top = Math.max(8, top) + "px";
}

function hideContextMenu() {
    contextMenu.classList.remove("visible");
    contextBookmarkId = null;
}

contextMenu.addEventListener("click", event => {
    const button = event.target.closest("button[data-action]");

    if (!button || contextBookmarkId === null) return;

    const action = button.dataset.action;

    const item = bookmarks.find(
        bookmark => bookmark.id === contextBookmarkId
    );

    if (!item) return;

    hideContextMenu();

    if (action === "open") {
        window.open(item.url, "_blank", "noopener");
    }

    if (action === "edit") {
        openModal(item);
    }

    if (action === "delete") {
        if (confirm(`Видалити закладку "${item.title}"?`)) {
            bookmarks = bookmarks.filter(
                bookmark => bookmark.id !== item.id
            );

            save();
            render();
        }
    }
});

// Close menu when clicking elsewhere

document.addEventListener("click", event => {
    if (!event.target.closest("#contextMenu")) {
        hideContextMenu();
    }
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        hideContextMenu();
        closeModal();
    }
});

window.addEventListener("scroll", hideContextMenu, true);
window.addEventListener("resize", hideContextMenu);


// =====================================
// SETTINGS
// =====================================

document.getElementById("settingsButton").addEventListener(
    "click",
    () => alert("Налаштування додамо окремо.")
);


// =====================================
// START
// =====================================

renderGroupOptions();
render();
