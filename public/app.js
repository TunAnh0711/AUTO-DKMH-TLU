const state = {
  config: null,
  portalInfo: null,
  semesterId: null,
  periodId: null,
  subjects: [],
  registered: [],
  selectedIds: [],
  activeSubjectId: null,
  availPage: 1,
  selPage: 1,
  isRunning: false,
  cycleCount: 0,
  requestCount: 0,
  classCache: {},
};

const $ = (sel) => document.querySelector(sel);

function showToast(message, isError = false) {
  const container = $("#toast-container");
  const el = document.createElement("div");
  el.className = `toast ${isError ? "error" : ""}`;
  el.innerHTML = `<span>${escapeHtml(message)}</span><button class="toast-close">×</button>`;
  el.querySelector(".toast-close").onclick = () => el.remove();
  container.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatSchedulesHtml(schedules = []) {
  return schedules
    .map(
      (s) => `
      <div class="sched-block">
        <div><strong>Tuần:</strong> ${escapeHtml(s.weeks)}</div>
        <div><strong>Thời gian:</strong> ${escapeHtml(s.time)}</div>
        <div><strong>Phòng:</strong> ${escapeHtml(s.room)}</div>
        <div><strong>Giáo viên:</strong> ${escapeHtml(s.teacher)}</div>
      </div>`
    )
    .join("");
}

function scheduleText(schedules = []) {
  return schedules.map((s) => `${s.weeks} ${s.time} ${s.room} ${s.teacher}`).join(" ").toLowerCase();
}

function findClassById(id) {
  const key = String(id).trim();
  for (const subj of state.subjects) {
    const cls = subj.classes.find(
      (c) => String(c.id) === key || String(c.code) === key || String(c.name) === key
    );
    if (cls) return cls;
  }
  return null;
}

function renderSemesterAndPeriodSelectors(info) {
  const semSel = $("#select-semester");
  const perSel = $("#select-period");
  const semesters = info.semesters || [];

  semSel.innerHTML = "";
  semesters.forEach((s) => {
    const opt = document.createElement("option");
    opt.value = s.id;
    opt.textContent = s.name || s.code;
    if (Number(s.id) === Number(state.semesterId)) opt.selected = true;
    semSel.appendChild(opt);
  });

  const currentSem = semesters.find((s) => Number(s.id) === Number(state.semesterId));
  const periods = currentSem?.periods || info.periods || [];
  perSel.innerHTML = "";
  if (periods.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "Không có đợt đăng ký";
    perSel.appendChild(opt);
  } else {
    periods.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.name;
      if (Number(p.id) === Number(state.periodId)) opt.selected = true;
      perSel.appendChild(opt);
    });
  }
}

function renderSubjects() {
  const q = $("#subject-search").value.trim().toLowerCase();
  const list = $("#subject-list");
  list.innerHTML = "";

  const filtered = state.subjects.filter((s) => s.name.toLowerCase().includes(q));
  if (filtered.length === 0) {
    list.innerHTML = `<li class="subject-item" style="color:#777;cursor:default;">Không có môn học nào</li>`;
    return;
  }

  filtered.forEach((subj) => {
    const hasSelected = subj.classes.some((c) => state.selectedIds.includes(c.id));
    const li = document.createElement("li");
    li.className = `subject-item ${subj.id === state.activeSubjectId ? "active" : ""}`;
    li.innerHTML = `
      ${hasSelected ? '<span class="subject-check">✓</span>' : ""}
      <span>${escapeHtml(subj.name)} (${subj.classes.length})</span>
    `;
    li.onclick = () => {
      state.activeSubjectId = subj.id;
      state.availPage = 1;
      renderSubjects();
      renderAvailableClasses();
    };
    list.appendChild(li);
  });
}

function renderAvailableClasses() {
  const tbody = $("#avail-tbody");
  const pagBar = $("#avail-pagination");
  tbody.innerHTML = "";
  pagBar.innerHTML = "";

  const subj = state.subjects.find((s) => s.id === state.activeSubjectId) || state.subjects[0];
  if (!subj) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#777;">Không có dữ liệu lớp học phần cho đợt này</td></tr>`;
    return;
  }

  const fName = $("#avail-filter-name").value.trim().toLowerCase();
  const fSize = $("#avail-filter-size").value.trim().toLowerCase();
  const fSched = $("#avail-filter-schedule").value.trim().toLowerCase();
  const pageSize = Number($("#avail-page-size").value || 10);

  const filtered = subj.classes.filter((c) => {
    const sizeStr = `${c.enrolled} / ${c.capacity}`;
    return (
      (c.name.toLowerCase().includes(fName) || String(c.code || "").toLowerCase().includes(fName)) &&
      sizeStr.toLowerCase().includes(fSize) &&
      scheduleText(c.schedules).includes(fSched)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (state.availPage > totalPages) state.availPage = totalPages;
  const start = (state.availPage - 1) * pageSize;
  const rows = filtered.slice(start, start + pageSize);

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#777;">Không tìm thấy lớp học phù hợp</td></tr>`;
    return;
  }

  rows.forEach((cls, idx) => {
    const isFull = cls.full ?? (cls.capacity > 0 && cls.enrolled >= cls.capacity);
    const isSelected = state.selectedIds.includes(cls.id);
    const tr = document.createElement("tr");
    if (cls.conflict) tr.className = "row-conflict";

    tr.innerHTML = `
      <td>${start + idx + 1}</td>
      <td>
        <button class="btn btn-tlu-blue btn-sm btn-add-class" ${isSelected ? "disabled" : ""}>
          ${isSelected ? "ĐÃ THÊM" : "THÊM"}
        </button>
      </td>
      <td>
        <strong>${escapeHtml(cls.name)}</strong>
        ${cls.registered ? '<span class="reg-badge">✓ Đã ĐK</span>' : ""}
        ${cls.conflict ? '<span class="conflict-tag">⚠️ Đã trùng lịch</span>' : ""}
        <div class="code-sub">Mã lớp: ${escapeHtml(cls.code)}</div>
      </td>
      <td class="${isFull ? "size-full" : ""}">${cls.enrolled} / ${cls.capacity}</td>
      <td>${formatSchedulesHtml(cls.schedules)}</td>
    `;

    tr.querySelector(".btn-add-class").onclick = () => {
      if (!state.selectedIds.includes(cls.id)) {
        state.selectedIds.push(cls.id);
        renderSubjects();
        renderAvailableClasses();
        renderSelectedClasses();
        showToast(`THÊM lớp "${cls.name}" thành công`);
      }
    };
    tbody.appendChild(tr);
  });

  const label = document.createElement("span");
  label.textContent = `Tổng ${filtered.length} lớp | Trang:`;
  pagBar.appendChild(label);
  for (let p = 1; p <= totalPages; p++) {
    const btn = document.createElement("button");
    btn.className = `page-btn ${p === state.availPage ? "active" : ""}`;
    btn.textContent = String(p);
    btn.onclick = () => {
      state.availPage = p;
      renderAvailableClasses();
    };
    pagBar.appendChild(btn);
  }
}

function renderSelectedClasses() {
  const tbody = $("#sel-tbody");
  const pagBar = $("#sel-pagination");
  tbody.innerHTML = "";
  pagBar.innerHTML = "";

  const fName = $("#sel-filter-name").value.trim().toLowerCase();
  const fSize = $("#sel-filter-size").value.trim().toLowerCase();
  const fSched = $("#sel-filter-schedule").value.trim().toLowerCase();
  const pageSize = Number($("#sel-page-size").value || 10);

  const items = state.selectedIds
    .map((id) => findClassById(id))
    .filter(Boolean)
    .filter((c) => {
      const sizeStr = `${c.enrolled} / ${c.capacity}`;
      return (
        (c.name.toLowerCase().includes(fName) || String(c.code || "").toLowerCase().includes(fName)) &&
        sizeStr.toLowerCase().includes(fSize) &&
        scheduleText(c.schedules).includes(fSched)
      );
    });

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  if (state.selPage > totalPages) state.selPage = totalPages;
  const start = (state.selPage - 1) * pageSize;
  const pageItems = items.slice(start, start + pageSize);

  if (pageItems.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;color:#777;">Chưa có lớp học nào được chọn</td></tr>`;
  } else {
    pageItems.forEach((cls, idx) => {
      const isFull = cls.full ?? (cls.capacity > 0 && cls.enrolled >= cls.capacity);
      const tr = document.createElement("tr");
      if (cls.conflict) tr.className = "row-conflict";

      tr.innerHTML = `
        <td>${start + idx + 1}</td>
        <td><button class="btn btn-tlu-red btn-sm btn-remove-sel">HỦY</button></td>
        <td>
          <strong>${escapeHtml(cls.name)}</strong>
          ${cls.conflict ? '<span class="conflict-tag">⚠️ Đã trùng lịch</span>' : ""}
          <div class="code-sub">Mã lớp: ${escapeHtml(cls.code)}</div>
        </td>
        <td class="${isFull ? "size-full" : ""}">${cls.enrolled} / ${cls.capacity}</td>
        <td>${formatSchedulesHtml(cls.schedules)}</td>
      `;

      tr.querySelector(".btn-remove-sel").onclick = () => {
        state.selectedIds = state.selectedIds.filter((id) => id !== cls.id);
        delete state.classCache[cls.id];
        renderSubjects();
        renderAvailableClasses();
        renderSelectedClasses();
      };
      tbody.appendChild(tr);
    });
  }

  const label = document.createElement("span");
  label.textContent = "Trang:";
  pagBar.appendChild(label);
  for (let p = 1; p <= totalPages; p++) {
    const btn = document.createElement("button");
    btn.className = `page-btn ${p === state.selPage ? "active" : ""}`;
    btn.textContent = String(p);
    btn.onclick = () => {
      state.selPage = p;
      renderSelectedClasses();
    };
    pagBar.appendChild(btn);
  }
}

function renderRegisteredClasses() {
  const tbody = $("#reg-tbody");
  tbody.innerHTML = "";
  $("#reg-count-text").textContent = `${state.registered.length} môn`;

  if (state.registered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#777;">Chưa đăng ký môn học nào trong học kỳ này</td></tr>`;
    return;
  }

  state.registered.forEach((cls, idx) => {
    const isFull = cls.capacity > 0 && cls.enrolled >= cls.capacity;
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td>${idx + 1}</td>
      <td><button class="btn btn-tlu-red btn-sm btn-cancel-reg">✖ HỦY LỚP HỌC</button></td>
      <td>${escapeHtml(cls.code || cls.id)}</td>
      <td>${escapeHtml(cls.name)}</td>
      <td class="${isFull ? "size-full" : ""}">${cls.enrolled}/${cls.capacity}</td>
      <td>${formatSchedulesHtml(cls.schedules)}</td>
    `;
    tr.querySelector(".btn-cancel-reg").onclick = async () => {
      if (!confirm(`Bạn có chắc chắn muốn hủy lớp "${cls.name}"?`)) return;
      try {
        const res = await ApiClient.unregisterClass({
          classId: cls.id,
          studentId: state.portalInfo?.studentId,
          periodId: state.periodId,
        });
        showToast(res.message || `Đã gửi hủy lớp "${cls.name}"`, !res.ok);
        await reloadCoursesAndRegistered();
      } catch (err) {
        showToast(err.message, true);
      }
    };
    tbody.appendChild(tr);
  });
}

function renderResultLogs() {
  $("#result-section").classList.remove("hidden");
  $("#res-cycle").textContent = state.cycleCount;
  $("#res-req-count").textContent = state.requestCount;
  $("#res-total-classes").textContent = state.selectedIds.length;

  if (state.portalInfo) {
    $("#res-name").textContent = state.portalInfo.name;
    $("#res-mssv").textContent = state.portalInfo.mssv;
  }

  const container = $("#res-class-logs");
  container.innerHTML = "";

  state.selectedIds.forEach((id) => {
    const cls = findClassById(id);
    const name = cls ? cls.name : id;
    const entry = state.classCache[id];
    if (!entry) return;

    const div = document.createElement("div");
    if (entry.status === "success") {
      div.className = "log-line-success";
      div.innerHTML = `Lớp học phần "<strong>${escapeHtml(name)}</strong>": ${escapeHtml(entry.message)} <a class="clear-cache-link" data-id="${escapeHtml(id)}">[Xóa bộ nhớ đệm]</a>`;
    } else if (entry.status === "conflict") {
      div.className = "log-line-conflict";
      div.innerHTML = `Lớp học phần "<strong>${escapeHtml(name)}</strong>": ${escapeHtml(entry.message)} <a class="clear-cache-link" data-id="${escapeHtml(id)}">[Xóa bộ nhớ đệm]</a>`;
    } else if (entry.status === "full") {
      div.className = "log-line-full";
      div.innerHTML = `${escapeHtml(entry.message)}${state.isRunning ? '<div class="log-retrying">Đang nỗ lực vào Lớp..</div>' : ""}`;
    } else {
      div.className = "log-line-full";
      div.innerHTML = `Lớp học phần "<strong>${escapeHtml(name)}</strong>": ${escapeHtml(entry.message)} <a class="clear-cache-link" data-id="${escapeHtml(id)}">[Xóa bộ nhớ đệm]</a>`;
    }

    const link = div.querySelector(".clear-cache-link");
    if (link) {
      link.onclick = () => {
        delete state.classCache[id];
        renderResultLogs();
      };
    }
    container.appendChild(div);
  });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function getRandomDelayMs() {
  if (!$("#chk-random-delay").checked) return 250;
  const min = Math.max(0, Number($("#delay-min").value || 0));
  const max = Math.max(min, Number($("#delay-max").value || 0));
  const sec = min + Math.random() * (max - min);
  return Math.max(150, sec * 1000);
}

async function startRegistrationLoop() {
  if (state.isRunning) return;
  if (state.selectedIds.length === 0) {
    showToast("Vui lòng chọn ít nhất 1 lớp học phần trước khi Submit!", true);
    return;
  }

  if ($("#chk-clear-error-cache").checked) {
    for (const [id, entry] of Object.entries(state.classCache)) {
      if (entry.status !== "success") delete state.classCache[id];
    }
  }

  state.isRunning = true;
  const btnSubmit = $("#btn-submit");
  btnSubmit.disabled = true;

  let round = 0;
  while (state.isRunning) {
    round += 1;
    state.cycleCount += 1;
    btnSubmit.textContent = `⟳ Loading...${state.cycleCount}`;
    $("#res-banner").textContent = `Đã gửi Request đăng ký vào Lớp học phần lần thứ ${round} và đang đợi kết quả...`;
    renderResultLogs();

    let hasPendingOrFull = false;
    for (const id of state.selectedIds) {
      if (!state.isRunning) break;
      const cached = state.classCache[id];
      if (cached && (cached.status === "success" || cached.status === "conflict" || cached.status === "error")) {
        continue;
      }

      state.requestCount += 1;
      try {
        const res = await ApiClient.registerClass({
          classId: id,
          studentId: state.portalInfo?.studentId,
          periodId: state.periodId,
        });
        state.classCache[id] = { status: res.status || "error", message: res.message || "" };
        if (res.status === "full") hasPendingOrFull = true;
      } catch (err) {
        state.classCache[id] = { status: "error", message: err.message };
      }

      renderResultLogs();
      await sleep(getRandomDelayMs());
    }

    await refreshRegisteredOnly();

    if (!hasPendingOrFull) {
      stopRegistrationLoop("Hoàn tất gửi request cho tất cả lớp đã chọn.");
      break;
    }
  }
}

function stopRegistrationLoop(bannerText = "Đã dừng gửi request.") {
  state.isRunning = false;
  const btnSubmit = $("#btn-submit");
  btnSubmit.disabled = false;
  btnSubmit.textContent = "Submit";
  $("#res-banner").textContent = bannerText;
  renderResultLogs();
}

async function refreshRegisteredOnly() {
  const regData = await ApiClient.getRegistered({ semesterId: state.semesterId });
  state.registered = regData.items || [];
  renderRegisteredClasses();
}

async function reloadCoursesAndRegistered() {
  const [coursesData, regData] = await Promise.all([
    ApiClient.getCourses({
      studentId: state.portalInfo?.studentId,
      semesterId: state.semesterId,
      periodId: state.periodId,
    }),
    ApiClient.getRegistered({ semesterId: state.semesterId }),
  ]);

  state.subjects = coursesData.subjects || [];
  state.registered = regData.items || [];

  if (!state.subjects.some((s) => s.id === state.activeSubjectId)) {
    state.activeSubjectId = state.subjects[0]?.id || null;
  }
  $("#fetched-time").textContent = coursesData.fetchedAt || new Date().toTimeString().slice(0, 8);

  renderSubjects();
  renderAvailableClasses();
  renderSelectedClasses();
  renderRegisteredClasses();
}

async function refreshAllData(customSemId = null, customPeriodId = null) {
  try {
    const info = await ApiClient.getPortalInfo({
      semesterId: customSemId,
      periodId: customPeriodId,
    });
    state.portalInfo = info;
    state.semesterId = info.semesterId;
    state.periodId = info.periodId;

    $("#info-portal").textContent = info.portalUrl || "sinhvien1.tlu.edu.vn";
    $("#info-student").textContent = info.name ? `${info.name} (${info.mssv})` : "--";
    renderSemesterAndPeriodSelectors(info);

    await reloadCoursesAndRegistered();
  } catch (err) {
    showToast(err.message, true);
  }
}

async function loadConfigToUi() {
  const cfg = await ApiClient.getConfig();
  state.config = cfg;
  const isProxy = cfg.mode === "proxy";
  const badge = $("#mode-badge");
  badge.textContent = isProxy ? "MODE: PROXY" : "MODE: TEST";
  badge.className = `mode-badge ${isProxy ? "proxy" : "test"}`;

  $("#cfg-mode").value = isProxy ? "proxy" : "test";
  $("#cfg-base-url").value = cfg.targetBaseUrl || "https://sinhvien1.tlu.edu.vn";
  $("#cfg-token").value = cfg.auth?.bearerToken || "";
  $("#cfg-cookie").value = cfg.auth?.cookie || "";
  $("#cfg-ep-student").value = cfg.endpoints?.student || "";
  $("#cfg-ep-seminfo").value = cfg.endpoints?.semesterInfo || "";
  $("#cfg-ep-semsall").value = cfg.endpoints?.semestersAll || "";
  $("#cfg-ep-courses").value = cfg.endpoints?.courses || "";
  $("#cfg-ep-registered").value = cfg.endpoints?.registered || "";
  $("#cfg-ep-register").value = cfg.endpoints?.register || "";
  $("#cfg-ep-unregister").value = cfg.endpoints?.unregister || "";
}

function bindEvents() {
  const modeBadge = $("#mode-badge");
  if (modeBadge) {
    modeBadge.onclick = async () => {
      const nextMode = state.config?.mode === "proxy" ? "test" : "proxy";
      try {
        await ApiClient.saveConfig({ mode: nextMode });
        await loadConfigToUi();
        state.selectedIds = [];
        state.classCache = {};
        await refreshAllData();
        showToast(
          nextMode === "proxy"
            ? "Đã chuyển sang MODE: PROXY (Cổng thật TLU sinhvien1.tlu.edu.vn)"
            : "Đã chuyển sang MODE: TEST (Ẩn danh: Môn A, Giáo viên A, Lớp A...)"
        );
      } catch (err) {
        showToast(err.message, true);
      }
    };
  }

  $("#select-semester").onchange = async (e) => {
    const semId = Number(e.target.value);
    state.selectedIds = [];
    state.classCache = {};
    await refreshAllData(semId, null);
  };

  $("#select-period").onchange = async (e) => {
    const perId = Number(e.target.value);
    state.periodId = perId;
    state.selectedIds = [];
    state.classCache = {};
    await reloadCoursesAndRegistered();
  };

  $("#btn-back").onclick = () => {
    const tableRadio = document.querySelector('input[name="inputMode"][value="table"]');
    if (tableRadio) {
      tableRadio.checked = true;
      $("#quick-input-panel").classList.add("hidden");
      $("#available-panel").classList.remove("hidden");
    }
    $("#subject-search").value = "";
    $("#avail-filter-name").value = "";
    $("#avail-filter-size").value = "";
    $("#avail-filter-schedule").value = "";
    state.availPage = 1;
    renderSubjects();
    renderAvailableClasses();
  };

  $("#subject-search").oninput = renderSubjects;
  $("#avail-filter-name").oninput = () => { state.availPage = 1; renderAvailableClasses(); };
  $("#avail-filter-size").oninput = () => { state.availPage = 1; renderAvailableClasses(); };
  $("#avail-filter-schedule").oninput = () => { state.availPage = 1; renderAvailableClasses(); };
  $("#avail-page-size").onchange = () => { state.availPage = 1; renderAvailableClasses(); };

  $("#sel-filter-name").oninput = () => { state.selPage = 1; renderSelectedClasses(); };
  $("#sel-filter-size").oninput = () => { state.selPage = 1; renderSelectedClasses(); };
  $("#sel-filter-schedule").oninput = () => { state.selPage = 1; renderSelectedClasses(); };
  $("#sel-page-size").onchange = () => { state.selPage = 1; renderSelectedClasses(); };

  document.querySelectorAll('input[name="inputMode"]').forEach((radio) => {
    radio.onchange = () => {
      const isQuick = radio.value === "quick" && radio.checked;
      $("#quick-input-panel").classList.toggle("hidden", !isQuick);
      $("#available-panel").classList.toggle("hidden", isQuick);
    };
  });

  $("#btn-quick-add").onclick = () => {
    const lines = $("#quick-class-input")
      .value.split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    let added = 0;
    lines.forEach((token) => {
      const cls = findClassById(token);
      if (cls && !state.selectedIds.includes(cls.id)) {
        state.selectedIds.push(cls.id);
        added += 1;
      }
    });
    renderSubjects();
    renderAvailableClasses();
    renderSelectedClasses();
    showToast(`Đã thêm ${added}/${lines.length} lớp vào danh sách chuẩn bị đăng ký`);
  };

  $("#btn-toggle-available").onclick = (e) => {
    const target = document.querySelector('input[name="inputMode"]:checked').value === "quick"
      ? $("#quick-input-panel")
      : $("#available-panel");
    const hidden = target.classList.toggle("hidden");
    e.target.textContent = hidden ? "Hiện bảng này" : "Ẩn bảng này";
  };

  $("#btn-toggle-selected").onclick = (e) => {
    const hidden = $("#selected-panel").classList.toggle("hidden");
    e.target.textContent = hidden ? "Hiện bảng này" : "Ẩn bảng này";
  };

  $("#btn-toggle-registered").onclick = (e) => {
    const hidden = $("#registered-panel").classList.toggle("hidden");
    e.target.textContent = hidden ? "Hiện bảng này" : "Ẩn bảng này";
  };

  $("#btn-reload-courses").onclick = async () => {
    try {
      await reloadCoursesAndRegistered();
      showToast("Đã tải lại danh sách lớp học!");
    } catch (err) {
      showToast(err.message, true);
    }
  };

  $("#btn-reload-registered").onclick = async () => {
    try {
      await refreshRegisteredOnly();
      showToast("Đã tải lại kết quả đăng ký!");
    } catch (err) {
      showToast(err.message, true);
    }
  };

  $("#btn-submit").onclick = startRegistrationLoop;
  $("#btn-stop").onclick = () => stopRegistrationLoop();

  $("#btn-open-config").onclick = () => $("#config-modal").classList.remove("hidden");
  $("#btn-close-config").onclick = () => $("#config-modal").classList.add("hidden");
  $("#btn-save-config").onclick = async () => {
    try {
      await ApiClient.saveConfig({
        mode: $("#cfg-mode").value,
        targetBaseUrl: $("#cfg-base-url").value.trim(),
        auth: {
          bearerToken: $("#cfg-token").value.trim(),
          cookie: $("#cfg-cookie").value.trim(),
        },
        endpoints: {
          student: $("#cfg-ep-student").value.trim(),
          semesterInfo: $("#cfg-ep-seminfo").value.trim(),
          semestersAll: $("#cfg-ep-semsall").value.trim(),
          courses: $("#cfg-ep-courses").value.trim(),
          registered: $("#cfg-ep-registered").value.trim(),
          register: $("#cfg-ep-register").value.trim(),
          unregister: $("#cfg-ep-unregister").value.trim(),
        },
      });
      await loadConfigToUi();
      $("#config-modal").classList.add("hidden");
      showToast("Đã lưu cấu hình API!");
      state.selectedIds = [];
      state.classCache = {};
      await refreshAllData();
    } catch (err) {
      showToast(err.message, true);
    }
  };
}

function setBootProgress(pct, text) {
  const bar = $("#boot-progress-bar");
  const status = $("#boot-status");
  if (bar) bar.style.width = `${pct}%`;
  if (status && text) status.textContent = text;
}

function hideBootScreen() {
  const boot = $("#boot-screen");
  if (!boot || boot.classList.contains("boot-hide")) return;
  setBootProgress(100, "Sẵn sàng!");
  setTimeout(() => {
    boot.classList.add("boot-hide");
    setTimeout(() => boot.remove(), 600);
  }, 220);
}

(async function init() {
  const minBootWait = sleep(1450);
  const bootEl = $("#boot-screen");
  if (bootEl) {
    bootEl.onclick = (e) => {
      if (e.target.closest("a")) return;
      hideBootScreen();
    };
  }

  try {
    bindEvents();
    setBootProgress(35, "Đang tải cấu hình hệ thống...");
    await loadConfigToUi();

    setBootProgress(70, "Đang đồng bộ danh sách môn học TLU...");
    await refreshAllData();
  } catch (err) {
    showToast(err.message || "Không thể khởi tạo dữ liệu", true);
  } finally {
    await minBootWait;
    hideBootScreen();
  }
})();
