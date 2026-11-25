"use strict";

const STORAGE_KEY = "habit-tracker-monthly-v1";
const DEFAULT_HABITS = [
  "Daily Prayers 5_time",
  "Quran Recitation daily_30min",
  "Morning & Evening Adhkar",
  "skill_practice daily_4+hour",
  "morning Exercise daily 30+min",
  "8+glass drink water",
  "fix_sleep time 10:00pm or 11:30pm",
  "fix_wakeup_time 5:00am or 7:00am",
  "daily 10min_after sleep (Self-Reflection)",
  "avoid_distraction completely"
];
const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY_NAMES = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const $ = (selector) => document.querySelector(selector);
const monthSelect = $("#month-select");
const yearSelect = $("#year-select");
const table = $("#habit-table");
const archiveSelect = $("#archive-select");
const model = loadModel();
let viewingArchive = "";

// Keep active month records and immutable archive snapshots in one browser save.
function loadModel() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.habits) && saved.months && saved.archives) return saved;
  } catch (error) {
    console.warn("Could not read the saved tracker; starting from the original October layout.", error);
  }
  return {
    habits: [...DEFAULT_HABITS],
    months: { "2026-10": { checks: {} } },
    archives: {}
  };
}

function saveModel() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
  showStatus("Saved in this browser");
}

function showStatus(message) {
  const status = $("#save-status");
  const dot = document.createElement("span");
  dot.className = "save-dot";
  status.replaceChildren(dot, document.createTextNode(message));
}

function currentKey() {
  return `${yearSelect.value}-${String(Number(monthSelect.value) + 1).padStart(2, "0")}`;
}

// Derive day counts and weekday labels from the selected calendar month.
function monthRecord(key = currentKey()) {
  if (!model.months[key]) model.months[key] = { checks: {} };
  model.months[key].checks ||= {};
  for (const habit of model.habits) model.months[key].checks[habit] ||= {};
  return model.months[key];
}

function getDateParts(key = currentKey()) {
  const [year, month] = key.split("-").map(Number);
  return { year, month: month - 1, days: new Date(year, month, 0).getDate() };
}

function getWeeks(dayCount) {
  const weeks = [];
  for (let start = 1; start <= dayCount; start += 7) {
    weeks.push({ number: weeks.length + 1, start, end: Math.min(start + 6, dayCount) });
  }
  return weeks;
}

function setUpSelectors() {
  MONTH_NAMES.forEach((name, index) => monthSelect.add(new Option(name, index)));
  const currentYear = new Date().getFullYear();
  for (let year = 2020; year <= currentYear + 12; year += 1) yearSelect.add(new Option(year, year));
  monthSelect.value = "9";
  yearSelect.value = "2026";
  const requestedMonth = new URLSearchParams(window.location.search).get("month");
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth || "")) {
    const { year, month } = getDateParts(requestedMonth);
    if (!yearSelect.querySelector(`option[value="${year}"]`)) yearSelect.add(new Option(year, year));
    monthSelect.value = String(month);
    yearSelect.value = String(year);
  }
  if (!yearSelect.value) yearSelect.add(new Option(2026, 2026));
  monthSelect.addEventListener("change", onMonthChange);
  yearSelect.addEventListener("change", onMonthChange);
  $("#new-month").addEventListener("click", startNewMonth);
  $("#add-habit").addEventListener("click", addHabit);
  $("#habit-form").addEventListener("submit", (event) => {
    event.preventDefault();
    commitNewHabit();
  });
  $("#cancel-habit").addEventListener("click", () => $("#habit-dialog").close());
  $("#export-data").addEventListener("click", exportBackup);
  $("#download-excel").addEventListener("click", downloadWorkbook);
  $("#share-excel").addEventListener("click", shareWorkbook);
  archiveSelect.addEventListener("change", showArchivedMonth);
  render();
}

function onMonthChange() {
  viewingArchive = "";
  archiveSelect.value = "";
  render();
}

function showArchivedMonth() {
  const archiveKey = archiveSelect.value;
  if (!archiveKey) {
    viewingArchive = "";
    render();
    return;
  }
  viewingArchive = archiveKey;
  const [year, month] = archiveKey.split("-").map(Number);
  monthSelect.value = String(month - 1);
  yearSelect.value = String(year);
  render();
}

function render() {
  const key = viewingArchive || currentKey();
  const { year, month, days } = getDateParts(key);
  const record = viewingArchive ? model.archives[viewingArchive].record : monthRecord(key);
  const weeks = getWeeks(days);
  const isReadOnly = Boolean(viewingArchive);
  document.body.classList.toggle("read-only", isReadOnly);
  $("#month-title").textContent = `${MONTH_NAMES[month]} ${year}`;
  $("#month-subtitle").textContent = isReadOnly
    ? `Archived record · ${new Date(model.archives[key].archivedAt).toLocaleDateString()}`
    : `${days} days · ${weeks.length} weeks · A little consistency adds up.`;
  const displayedHabits = isReadOnly ? model.archives[key].habits || model.habits : model.habits;
  $("#habit-count").textContent = `${displayedHabits.length} ${displayedHabits.length === 1 ? "habit" : "habits"}`;
  buildTable(record, displayedHabits, year, month, days, weeks, isReadOnly);
  renderSummary(record, displayedHabits, days, weeks);
  renderArchiveOptions();
  if (!isReadOnly) saveModel();
}

// Build the spreadsheet grid from the selected month's saved check marks.
function makeCell(tag, text, className = "") {
  const cell = document.createElement(tag);
  if (text !== undefined) cell.textContent = text;
  if (className) cell.className = className;
  return cell;
}

function buildTable(record, habits, year, month, days, weeks, isReadOnly) {
  table.replaceChildren();
  const head = document.createElement("thead");
  const taglineRow = document.createElement("tr");
  taglineRow.className = "tagline-row";
  taglineRow.append(makeCell("th", "", "habit-head"));
  const taglineDays = Math.min(days, 14);
  const tagline = makeCell("th", "Stay consistent Build your life", "tracker-tagline");
  tagline.colSpan = taglineDays;
  taglineRow.append(tagline);
  const taglineSpacer = makeCell("th");
  taglineSpacer.colSpan = days - taglineDays + 4;
  taglineRow.append(taglineSpacer);

  const weekRow = document.createElement("tr");
  weekRow.className = "week-row";
  weekRow.append(makeCell("th", "HABITS", "habit-head"));
  weeks.forEach((week) => {
    const band = makeCell("th", `WEEK ${week.number}`, "week-band");
    band.colSpan = week.end - week.start + 1;
    band.dataset.week = String(week.number);
    weekRow.append(band);
  });
  weekRow.append(
    makeCell("th", "GOAL", "metric-head"),
    makeCell("th", "DONE", "metric-head"),
    makeCell("th", "MISSED", "metric-head"),
    makeCell("th", "PROGRESS", "metric-head progress-cell")
  );
  const dateRow = document.createElement("tr");
  dateRow.className = "date-row";
  dateRow.append(makeCell("th", "Dates", "habit-head"));
  for (let day = 1; day <= days; day += 1) {
    const weekNumber = Math.ceil(day / 7);
    const dateCell = makeCell("th", String(day), day % 7 === 1 ? "week-start" : "");
    dateCell.dataset.week = String(weekNumber);
    dateRow.append(dateCell);
  }
  dateRow.append(
    makeCell("th", "Days", "metric-head"),
    makeCell("th", "Done", "metric-head"),
    makeCell("th", "Missed", "metric-head"),
    makeCell("th", "Rate", "metric-head progress-cell")
  );
  const dayRow = document.createElement("tr");
  dayRow.className = "day-row";
  dayRow.append(makeCell("th", "Days of week", "habit-head"));
  for (let day = 1; day <= days; day += 1) {
    const weekNumber = Math.ceil(day / 7);
    const weekday = DAY_NAMES[new Date(year, month, day).getDay()];
    const weekdayCell = makeCell("th", weekday, day % 7 === 1 ? "week-start" : "");
    weekdayCell.dataset.week = String(weekNumber);
    dayRow.append(weekdayCell);
  }
  dayRow.append(
    makeCell("th", "Goal", "metric-head"),
    makeCell("th", "Done", "metric-head"),
    makeCell("th", "Missed", "metric-head"),
    makeCell("th", "", "metric-head progress-cell")
  );
  head.append(taglineRow, weekRow, dateRow, dayRow);
  table.append(head);

  const body = document.createElement("tbody");
  habits.forEach((habit, habitIndex) => {
    const row = document.createElement("tr");
    const habitCell = makeCell("td", undefined, "habit-cell");
    const content = document.createElement("div");
    content.className = "habit-content";
    const name = document.createElement("input");
    name.className = "habit-name";
    name.value = habit;
    name.setAttribute("aria-label", `Edit habit ${habit}`);
    name.disabled = isReadOnly;
    name.addEventListener("change", () => renameHabit(habitIndex, name.value));
    content.append(name);
    content.append(actionButton("↑", "Move habit up", () => moveHabit(habitIndex, -1), isReadOnly || habitIndex === 0));
    content.append(actionButton("↓", "Move habit down", () => moveHabit(habitIndex, 1), isReadOnly || habitIndex === habits.length - 1));
    content.append(actionButton("×", "Delete habit", () => deleteHabit(habitIndex), isReadOnly, "delete"));
    habitCell.append(content);
    row.append(habitCell);
    let completed = 0;
    for (let day = 1; day <= days; day += 1) {
      const checked = Boolean(record.checks[habit]?.[day]);
      if (checked) completed += 1;
      const dayCell = makeCell("td", undefined, `day-cell${day % 7 === 1 ? " week-start" : ""}`);
      dayCell.dataset.week = String(Math.ceil(day / 7));
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "day-toggle";
      toggle.textContent = "✓";
      toggle.setAttribute("role", "checkbox");
      toggle.setAttribute("aria-label", `${habit}, ${MONTH_NAMES[month]} ${day}`);
      toggle.setAttribute("aria-checked", String(checked));
      toggle.disabled = isReadOnly;
      toggle.addEventListener("click", () => toggleDay(habit, day));
      dayCell.append(toggle);
      row.append(dayCell);
    }
    row.append(
      makeCell("td", String(days), "metric-cell goal-cell"),
      makeCell("td", String(completed), "metric-cell total-cell"),
      makeCell("td", String(days - completed), "metric-cell" )
    );
    const progressCell = makeCell("td", undefined, "progress-cell");
    const progress = document.createElement("div");
    progress.className = "mini-progress";
    const track = document.createElement("span");
    track.className = "mini-track";
    const fill = document.createElement("span");
    fill.className = "mini-fill";
    fill.style.width = `${days ? (completed / days) * 100 : 0}%`;
    track.append(fill);
    const percentage = document.createElement("span");
    percentage.className = "mini-percent";
    percentage.textContent = `${completed}/${days} · ${days ? Math.round((completed / days) * 100) : 0}%`;
    progress.append(track, percentage);
    progressCell.append(progress);
    row.append(progressCell);
    body.append(row);
  });
  table.append(body);
  table.append(buildTotals(record, habits, days));
}

function actionButton(text, label, action, disabled, extraClass = "") {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `row-action ${extraClass}`;
  button.textContent = text;
  button.title = label;
  button.setAttribute("aria-label", label);
  button.disabled = disabled;
  button.addEventListener("click", action);
  return button;
}

function buildTotals(record, habits, days) {
  const totals = document.createElement("tfoot");
  const completedRow = document.createElement("tr");
  const incompleteRow = document.createElement("tr");
  completedRow.append(makeCell("th", "Habits Completed", "habit-head row-label"));
  incompleteRow.append(makeCell("th", "Habits Incomplete", "habit-head row-label"));
  for (let day = 1; day <= days; day += 1) {
    let complete = 0;
    habits.forEach((habit) => { if (record.checks[habit]?.[day]) complete += 1; });
    completedRow.append(makeCell("td", String(complete), "total-cell"));
    incompleteRow.append(makeCell("td", String(habits.length - complete), ""));
  }
  for (let column = 0; column < 4; column += 1) {
    completedRow.append(makeCell("td", "—", ""));
    incompleteRow.append(makeCell("td", "—", ""));
  }
  totals.append(completedRow, incompleteRow);
  return totals;
}

function renderSummary(record, habits, days, weeks) {
  let completed = 0;
  const perHabit = habits.map((habit) => {
    const count = Object.values(record.checks[habit] || {}).filter(Boolean).length;
    completed += count;
    return { habit, count };
  });
  const possible = habits.length * days;
  const incomplete = possible - completed;
  const percentage = possible ? Math.round((completed / possible) * 100) : 0;
  $("#monthly-donut").style.background = `conic-gradient(var(--green) ${percentage}%, #e9eee9 ${percentage}% 100%)`;
  $("#monthly-donut").setAttribute("aria-label", `Monthly progress ${percentage} percent`);
  $("#monthly-percent").textContent = `${percentage}%`;
  $("#monthly-fraction").textContent = `${completed} / ${possible}`;
  $("#monthly-completed").textContent = String(completed);
  $("#monthly-incomplete").textContent = String(incomplete);
  $("#monthly-possible").textContent = String(possible);
  if (perHabit.length) {
    const sorted = [...perHabit].sort((first, second) => second.count - first.count);
    const best = sorted[0];
    const lowest = sorted[sorted.length - 1];
    $("#best-habit").textContent = best.habit;
    $("#best-score").textContent = `${best.count} of ${days} days · ${Math.round((best.count / days) * 100)}%`;
    $("#lowest-habit").textContent = lowest.habit;
    $("#lowest-score").textContent = `${lowest.count} of ${days} days · ${Math.round((lowest.count / days) * 100)}%`;
  } else {
    $("#best-habit").textContent = "—";
    $("#best-score").textContent = "Add a habit to begin";
    $("#lowest-habit").textContent = "—";
    $("#lowest-score").textContent = "Add a habit to begin";
  }
  const weekly = $("#weekly-summary");
  weekly.replaceChildren();
  weeks.forEach((week) => {
    let weekCompleted = 0;
    for (const habit of habits) {
      for (let day = week.start; day <= week.end; day += 1) {
        if (record.checks[habit]?.[day]) weekCompleted += 1;
      }
    }
    const weekPossible = habits.length * (week.end - week.start + 1);
    const weekIncomplete = weekPossible - weekCompleted;
    const weekPercent = weekPossible ? Math.round((weekCompleted / weekPossible) * 100) : 0;
    const item = document.createElement("div");
    item.className = "week-summary";
    item.dataset.week = String(week.number);
    const heading = document.createElement("div");
    heading.className = "week-summary-head";
    heading.append(makeCell("strong", `Week ${week.number}`));
    const indicator = document.createElement("div");
    indicator.className = "week-progress";
    indicator.style.setProperty("--week-progress", `${weekPercent}%`);
    indicator.setAttribute("role", "img");
    indicator.setAttribute("aria-label", `Week ${week.number}: ${weekCompleted} of ${weekPossible} goal, ${weekPercent} percent complete`);
    indicator.append(makeCell("span", `${weekPercent}%`), makeCell("small", `${weekCompleted}/${weekPossible}`));
    heading.append(indicator);
    const detail = document.createElement("div");
    detail.className = "week-detail";
    detail.append(makeCell("span", `${weekCompleted} completed · ${weekPossible} goal`), makeCell("span", `${weekIncomplete} incomplete`));
    item.append(heading, detail);
    weekly.append(item);
  });
}

function renderArchiveOptions() {
  const selected = viewingArchive;
  archiveSelect.replaceChildren(new Option("Choose a saved month", ""));
  Object.keys(model.archives).sort().reverse().forEach((key) => {
    const { year, month } = getDateParts(key);
    archiveSelect.add(new Option(`${MONTH_NAMES[month]} ${year}`, key));
  });
  archiveSelect.value = selected;
}

// Habit actions update the shared active list while archived snapshots stay intact.
function toggleDay(habit, day) {
  const record = monthRecord();
  record.checks[habit] ||= {};
  record.checks[habit][day] = !record.checks[habit][day];
  saveModel();
  render();
}

function renameHabit(index, nextName) {
  const cleanName = nextName.trim();
  const previousName = model.habits[index];
  if (!cleanName) {
    render();
    return;
  }
  if (cleanName !== previousName && model.habits.includes(cleanName)) {
    showStatus("That habit name already exists.");
    render();
    return;
  }
  if (cleanName === previousName) return;
  model.habits[index] = cleanName;
  for (const record of Object.values(model.months)) {
    if (record.checks[previousName]) record.checks[cleanName] = record.checks[previousName], delete record.checks[previousName];
  }
  saveModel();
  render();
}

function addHabit() {
  if (viewingArchive) return;
  $("#habit-input").value = "";
  $("#habit-error").textContent = "";
  $("#habit-dialog").showModal();
  $("#habit-input").focus();
}

function commitNewHabit() {
  const cleanName = $("#habit-input").value.trim();
  if (!cleanName) {
    $("#habit-error").textContent = "Enter a name for this habit.";
    return;
  }
  if (model.habits.includes(cleanName)) {
    $("#habit-error").textContent = "That habit already exists.";
    return;
  }
  model.habits.push(cleanName);
  for (const record of Object.values(model.months)) record.checks[cleanName] = {};
  $("#habit-dialog").close();
  saveModel();
  render();
}

function deleteHabit(index) {
  if (viewingArchive || !window.confirm(`Delete “${model.habits[index]}” from your active tracker?`)) return;
  const [removed] = model.habits.splice(index, 1);
  for (const record of Object.values(model.months)) delete record.checks[removed];
  saveModel();
  render();
}

function moveHabit(index, direction) {
  const target = index + direction;
  if (target < 0 || target >= model.habits.length || viewingArchive) return;
  [model.habits[index], model.habits[target]] = [model.habits[target], model.habits[index]];
  saveModel();
  render();
}

async function startNewMonth() {
  if (viewingArchive) {
    showStatus("Choose a current month before starting a new one.");
    return;
  }
  const dialog = $("#confirm-dialog");
  const result = await new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true });
    dialog.showModal();
  });
  if (result !== "confirm") return;
  const sourceKey = currentKey();
  const [year, month] = sourceKey.split("-").map(Number);
  const nextDate = new Date(year, month, 1);
  const targetKey = `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, "0")}`;
  const source = monthRecord(sourceKey);
  // Preserve the first archive and never clear an already-saved destination month.
  if (!model.archives[sourceKey]) {
    model.archives[sourceKey] = {
      archivedAt: new Date().toISOString(),
      habits: [...model.habits],
      record: JSON.parse(JSON.stringify(source))
    };
  }
  if (model.months[targetKey]) {
    saveModel();
    monthSelect.value = String(nextDate.getMonth());
    yearSelect.value = String(nextDate.getFullYear());
    render();
    showStatus(`${MONTH_NAMES[nextDate.getMonth()]} ${nextDate.getFullYear()} already has saved data. It was opened without changing it.`);
    return;
  }
  model.months[targetKey] = { checks: Object.fromEntries(model.habits.map((habit) => [habit, {}])) };
  monthSelect.value = String(nextDate.getMonth());
  if (!yearSelect.querySelector(`option[value="${nextDate.getFullYear()}"]`)) yearSelect.add(new Option(nextDate.getFullYear(), nextDate.getFullYear()));
  yearSelect.value = String(nextDate.getFullYear());
  viewingArchive = "";
  archiveSelect.value = "";
  saveModel();
  render();
}

function exportBackup() {
  const content = JSON.stringify({ ...model, exportedAt: new Date().toISOString() }, null, 2);
  const blob = new Blob([content], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "habit-tracker-backup.json";
  link.click();
  URL.revokeObjectURL(link.href);
}

function workbookPayload() {
  const key = viewingArchive || currentKey();
  const archive = viewingArchive ? model.archives[key] : null;
  const record = archive ? archive.record : monthRecord(key);
  const habits = archive ? archive.habits || model.habits : model.habits;
  return { key, habits, checks: record.checks };
}

async function createWorkbookFile() {
  const response = await fetch("/export.xlsx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(workbookPayload())
  });
  if (!response.ok) throw new Error("The Excel export could not be created.");
  const filename = response.headers.get("Content-Disposition")?.match(/filename="([^"]+)"/)?.[1]
    || "Habit_Tracker.xlsx";
  return new File(
    [await response.blob()],
    filename,
    { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }
  );
}

function downloadFile(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadWorkbook() {
  const trackerUrl = new URL(window.location.href);
  trackerUrl.searchParams.set("month", currentKey());
  trackerUrl.searchParams.delete("archive");
  window.open(trackerUrl.href, "_blank");

  try {
    const file = await createWorkbookFile();
    downloadFile(file);
    showStatus(`${file.name} downloaded.`);
  } catch (error) {
    showStatus(error.message || "Excel download failed. Start the tracker with server.py.");
  }
}

async function shareWorkbook() {
  let workbook;
  try {
    workbook = await createWorkbookFile();
  } catch (error) {
    showStatus(error.message || "Workbook unavailable. Use DOWNLOAD to export it.");
    return;
  }

  if (navigator.share && navigator.canShare?.({ files: [workbook] })) {
    try {
      await navigator.share({
        files: [workbook],
        title: "Monthly Habit Tracker",
        text: "Editable offline habit tracker"
      });
      showStatus("Workbook shared.");
    } catch (error) {
      if (error.name === "AbortError") return;
      downloadFile(workbook);
      showStatus("Workbook downloaded. Attach the .xlsx file to share it with friends.");
    }
    return;
  }

  downloadFile(workbook);
  showStatus("Workbook downloaded. Attach the .xlsx file to share it with friends.");
}

setUpSelectors();