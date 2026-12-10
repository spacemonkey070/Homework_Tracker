document.addEventListener("DOMContentLoaded", () => {

    // Class names can come from Canvas, so never put them into HTML raw
    const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    // "14:30" -> "2:30 PM"
    const formatTime = t => {
        const m = /^(\d{1,2}):(\d{2})/.exec(t || "");
        if (!m) return t || "";
        const h = Number(m[1]);
        return `${h % 12 || 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
    };

    // View Switching: each button's data-view names the section it shows
    const viewBtns = document.querySelectorAll("#view-switch [data-view]");
    viewBtns.forEach(btn => btn.addEventListener("click", () => {
        viewBtns.forEach(b => {
            const show = b === btn;
            document.getElementById(b.dataset.view).classList.toggle("hidden", !show);
            b.setAttribute("aria-pressed", String(show));
        });
        if (btn.dataset.view === "schedule-view") renderWeek();
    }));

    // Popup + Form
    const addBtn = document.getElementById("add-class-btn");
    const formPopup = document.getElementById("add-class-form");
    const overlay = document.getElementById("form-overlay");
    const saveBtn = document.getElementById("save-class-btn");
    const cancelBtn = document.getElementById("cancel-class-btn");

    addBtn.addEventListener("click", () => {
        formPopup.classList.remove("hidden");
        overlay.classList.remove("hidden");
    });

    cancelBtn.addEventListener("click", () => {
        formPopup.classList.add("hidden");
        overlay.classList.add("hidden");
        resetForm();
    });

    function resetForm() {
        document.getElementById("class-name").value = "";
        document.getElementById("class-time").value = "";
        document.getElementById("class-room").value = "";
        document.getElementById("class-color").value = "#4caf50";
        document.querySelectorAll(".day-checkbox").forEach(cb => cb.checked = false);
        document.getElementById("class-form-msg").textContent = "";
    }

    // Class Storage
    let classes = [];
    try { classes = JSON.parse(localStorage.getItem("classes")) || []; } catch (e) {}
    if (!Array.isArray(classes)) classes = [];

    saveBtn.addEventListener("click", () => {
        const name = document.getElementById("class-name").value.trim();
        const time = document.getElementById("class-time").value;
        const room = document.getElementById("class-room").value.trim();
        const color = document.getElementById("class-color").value;

        const dayCheckboxes = document.querySelectorAll(".day-checkbox:checked");
        const days = Array.from(dayCheckboxes).map(cb => cb.value);

        if (!name || days.length === 0 || !time) {
            document.getElementById("class-form-msg").textContent = "Enter a class name, pick at least one day, and set a time.";
            return;
        }

        const newClass = { name, days, time, room, color };
        classes.push(newClass);
        localStorage.setItem("classes", JSON.stringify(classes));

        renderClasses();

        formPopup.classList.add("hidden");
        overlay.classList.add("hidden");
        resetForm();
    });

    function renderClasses() {
        const container = document.getElementById("class-boxes");
        container.innerHTML = "";

        classes.forEach((cls, index) => {
            const box = document.createElement("div");
            box.classList.add("class-box");
            box.style.setProperty("--c", cls.color || "#888888");

            // Canvas imports leave days/time/room blank
            box.innerHTML = `
                <div class="class-box-top">
                    <span class="class-title">${esc(cls.name)}</span>
                    <button class="delete-class-btn" type="button" aria-label="Delete ${esc(cls.name)}" title="Delete class">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/></svg>
                    </button>
                </div>
                <dl class="class-meta">
                    <div><dt>Days</dt><dd>${esc((cls.days || []).map(d => d.slice(0, 3)).join(", ") || "Not set")}</dd></div>
                    <div><dt>Time</dt><dd>${esc(formatTime(cls.time) || "Not set")}</dd></div>
                    <div><dt>Room</dt><dd>${esc(cls.room || "Not set")}</dd></div>
                    ${cls.final && cls.final.date ? `<div><dt>Final</dt><dd>${esc(new Date(cls.final.date + "T12:00").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }))}, ${esc(formatTime(cls.final.start))}</dd></div>` : ""}
                </dl>
            `;

            container.appendChild(box);

            const deleteBtn = box.querySelector(".delete-class-btn");
            deleteBtn.addEventListener("click", () => {
                pendingDeleteIndex = index;
                document.getElementById("delete-overlay").classList.remove("hidden");
            });
        });
    }
    renderClasses();

    function renderWeek() {
        const week = document.getElementById("week-layout");
        week.innerHTML = "";

        const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

        days.forEach(day => {
            const dayBox = document.createElement("div");
            dayBox.classList.add("week-day");
            dayBox.innerHTML = `<strong>${day}</strong>`;
            const todaysClasses = classes
                .filter(cls => (cls.days || []).includes(day))
                .sort((a,b) => (a.time || "").localeCompare(b.time || ""));

            todaysClasses.forEach(cls => {
                const classItem = document.createElement("div");
                classItem.classList.add("week-class-item");
                classItem.style.setProperty("--c", cls.color || "#888888");
                classItem.innerHTML = `
                    <div><strong>${esc(cls.name)}</strong></div>
                    <div>${esc(formatTime(cls.time))}</div>
                    <div>${esc(cls.room)}</div>
                    `;
                dayBox.appendChild(classItem);
            })
            week.appendChild(dayBox);
        });
    }
    renderWeek();

    // Finals.js edits the same list, so a class saved here never drops its final (and the reverse)
    window.HWClasses = {
        list: classes,
        save() {
            localStorage.setItem("classes", JSON.stringify(classes));
            renderClasses();
            renderWeek();
        },
        esc,
        formatTime
    };

    let pendingDeleteIndex = null;

    const deleteOverlay = document.getElementById("delete-overlay");
    const confirmDeleteBtn = document.getElementById("confirm-delete-btn");
    const cancelDeleteBtn = document.getElementById("cancel-delete-btn");

    confirmDeleteBtn.addEventListener("click", () => {
        if (pendingDeleteIndex !== null) {
            classes.splice(pendingDeleteIndex, 1);
            localStorage.setItem("classes", JSON.stringify(classes));
            renderClasses();
            renderWeek();
        }
        deleteOverlay.classList.add("hidden");
        pendingDeleteIndex = null;
    });

    cancelDeleteBtn.addEventListener("click", () => {
        deleteOverlay.classList.add("hidden");
        pendingDeleteIndex = null;
    });
});
