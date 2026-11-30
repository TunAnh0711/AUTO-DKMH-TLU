import http from "node:http";
import https from "node:https";
import tls from "node:tls";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, "public");
const CONFIG_PATH = path.join(__dirname, "tlu-config.json");
const CERT_PATH = path.join(__dirname, "certs", "sectigo-dv-ca.pem");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

const DEFAULT_ENDPOINTS = {
  student: "/education/api/student/getstudentbylogin",
  semesterInfo: "/education/api/semester/semester_info",
  semestersAll: "/education/api/semester/getwithfullsub",
  courses: "/education/api/cs_reg_mongo/findByPeriod",
  registered: "/education/api/StudentCourseSubject/studentLoginUser",
  register: "/education/api/cs_reg_mongo/add-register",
  unregister: "/education/api/cs_reg_mongo/remove-register",
};

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    const mode = raw.mode === "proxy" ? "proxy" : "test";
    return {
      mode,
      port: Number(raw.port || 3000),
      targetBaseUrl: raw.targetBaseUrl || "https://sinhvien1.tlu.edu.vn",
      auth: { bearerToken: "", cookie: "", ...(raw.auth || {}) },
      endpoints: { ...DEFAULT_ENDPOINTS, ...(raw.endpoints || {}) },
    };
  } catch {
    return {
      mode: "test",
      port: 3000,
      targetBaseUrl: "https://sinhvien1.tlu.edu.vn",
      auth: { bearerToken: "", cookie: "" },
      endpoints: { ...DEFAULT_ENDPOINTS },
    };
  }
}

function saveConfig(next) {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), "utf8");
}

// --- TLS Agent with Sectigo Intermediate CA (fixes UNABLE_TO_VERIFY_LEAF_SIGNATURE) ---
let cachedAgent = null;

async function getHttpsAgent() {
  if (cachedAgent) return cachedAgent;
  let extraCa = [];
  try {
    if (fs.existsSync(CERT_PATH)) {
      extraCa = [fs.readFileSync(CERT_PATH, "utf8")];
    } else {
      const derBuf = await new Promise((resolve, reject) => {
        http
          .get("http://crt.sectigo.com/SectigoRSADomainValidationSecureServerCA.crt", (res) => {
            const chunks = [];
            res.on("data", (c) => chunks.push(c));
            res.on("end", () => resolve(Buffer.concat(chunks)));
          })
          .on("error", reject);
      });
      const pem = new crypto.X509Certificate(derBuf).toString();
      fs.mkdirSync(path.dirname(CERT_PATH), { recursive: true });
      fs.writeFileSync(CERT_PATH, pem, "utf8");
      extraCa = [pem];
    }
  } catch (err) {
    console.warn("Warning: Could not load Sectigo intermediate CA:", err.message);
  }
  cachedAgent = new https.Agent({
    ca: [...tls.rootCertificates, ...extraCa],
    keepAlive: true,
  });
  return cachedAgent;
}

// --- Proxy Cache & Helpers ---
const proxyCache = {
  studentId: null,
  periodId: null,
  semesterId: null,
  rawDtoById: new Map(),
  registeredDtoById: new Map(),
};

function formatDateUtc7(epochMs) {
  if (!epochMs) return "";
  const d = new Date(Number(epochMs) + 7 * 3600 * 1000);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatWeekDay(weekIndex) {
  if (weekIndex === 8) return "Chủ nhật";
  if (weekIndex >= 2 && weekIndex <= 7) return `Thứ ${weekIndex}`;
  return `Thứ ${weekIndex || "?"}`;
}

function normalizeTimetables(timetables) {
  if (!Array.isArray(timetables) || timetables.length === 0) {
    return [{ weeks: "Chưa có thời khóa biểu", time: "-", room: "-", teacher: "-" }];
  }
  return timetables.map((t) => {
    const startStr = formatDateUtc7(t.startDate);
    const endStr = formatDateUtc7(t.endDate);
    const dateRange = startStr && endStr ? ` (${startStr} -> ${endStr})` : "";
    const weeks = `${t.fromWeek ?? "?"} -> ${t.toWeek ?? "?"}${dateRange}`;
    const startHour = t.start || t.startHour?.name || "";
    const endHour = t.end || t.endHour?.name || "";
    const time = `${formatWeekDay(t.weekIndex)} : ${startHour} -> ${endHour}`.trim();
    const room = t.roomName || t.room?.name || "Chưa có phòng";
    const teacher = t.teacherName || t.teacher?.displayName || "Chưa phân công";
    return { weeks, time, room, teacher };
  });
}

function normalizeCourseDto(dto, subjectFallbackName, parentLabel = null) {
  const id = String(dto.id);
  proxyCache.rawDtoById.set(id, dto);

  const rawName = dto.displayName || `${subjectFallbackName || ""} (${dto.shortCode || dto.code || id})`.trim();
  const name = parentLabel ? `${rawName} [Thành phần]` : rawName;
  const enrolled = Number(dto.numberStudent ?? 0);
  const capacity = Number(dto.maxStudent ?? 0);
  const full = Boolean(dto.isFullClass) || (capacity > 0 && enrolled >= capacity);

  return {
    id,
    code: dto.shortCode || dto.code || id,
    name,
    enrolled,
    capacity,
    full,
    conflict: Boolean(dto.isOvelapTime),
    overlapClasses: Array.isArray(dto.overLapClasses) ? dto.overLapClasses : [],
    registered: Boolean(dto.isSelected),
    status: dto.status,
    schedules: normalizeTimetables(dto.timetables),
  };
}

async function tluRequest(config, method, endpointPath, body = null) {
  const base = new URL(config.targetBaseUrl || "https://sinhvien1.tlu.edu.vn");
  const cleanPath = endpointPath.startsWith("/") ? endpointPath : `/${endpointPath}`;
  const targetUrl = new URL(cleanPath, base);

  const headers = {
    Accept: "application/json, text/plain, */*",
  };
  if (config.auth?.bearerToken) {
    headers.Authorization = config.auth.bearerToken.startsWith("Bearer ")
      ? config.auth.bearerToken
      : `Bearer ${config.auth.bearerToken}`;
  }
  if (config.auth?.cookie) {
    headers.Cookie = config.auth.cookie;
  }

  let payload = null;
  if (method !== "GET" && method !== "HEAD" && body !== null && body !== undefined) {
    payload = JSON.stringify(body);
    headers["Content-Type"] = "application/json; charset=utf-8";
    headers["Content-Length"] = Buffer.byteLength(payload);
  }

  const agent = targetUrl.protocol === "https:" ? await getHttpsAgent() : undefined;
  const mod = targetUrl.protocol === "https:" ? https : http;

  return new Promise((resolve, reject) => {
    const req = mod.request(
      targetUrl,
      { method, headers, agent },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let data = text;
          try {
            data = text ? JSON.parse(text) : null;
          } catch {
            // keep text
          }
          resolve({ status: res.statusCode, data });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function assertTluOk(res, contextLabel) {
  if (res.status === 401 || res.status === 403) {
    const msg = res.data?.error_description || res.data?.message || "Token hết hạn hoặc không hợp lệ (401/403). Hãy lấy lại Bearer Token mới.";
    const err = new Error(`${contextLabel}: ${msg}`);
    err.statusCode = res.status;
    throw err;
  }
  if (res.status >= 400) {
    const msg = typeof res.data === "string" ? res.data.slice(0, 200) : res.data?.message || `HTTP ${res.status}`;
    const err = new Error(`${contextLabel}: ${msg}`);
    err.statusCode = res.status;
    throw err;
  }
  return res.data;
}

function mapRegisterResult(data, clsName, clsCode) {
  if (!data || data.status === undefined || data.status === null) {
    return { status: "error", message: "Có lỗi xảy ra khi đăng ký lớp học phần." };
  }
  switch (Number(data.status)) {
    case 0:
      return { status: "success", message: `Bạn đã đăng ký thành công lớp học phần [ ${clsCode || clsName} ].` };
    case -1:
      return { status: "success", message: "Lớp học phần đã đăng ký từ trước." };
    case -2:
      return { status: "conflict", message: "Lớp học phần này bị trùng lịch với một lớp học phần bạn đã đăng ký." };
    case -4:
      return { status: "conflict", message: "Bạn đã đăng ký môn học này rồi." };
    case -5:
      return { status: "error", message: `Bạn cần đăng ký học phần [ ${data.message || ""} ] trước khi có thể đăng ký lớp học phần này.` };
    case -6:
      return { status: "full", message: `${clsName}: đã FULL (Lớp đã đầy).` };
    case -7:
      return { status: "error", message: "Bạn không có quyền đăng ký học cho sinh viên này!." };
    case -8:
    case -9:
    case -10:
      return { status: "error", message: data.message || `Không thể đăng ký (mã lỗi ${data.status}).` };
    default:
      return { status: "error", message: data.message || `Mã phản hồi: ${data.status}` };
  }
}

// --- Test Mode State (Môn A, B, C; Giáo viên A, B, C; Lớp A, B, C...) ---
const testState = {
  student: {
    studentId: 99999,
    name: "Sinh viên A",
    mssv: "2351170001",
    portalUrl: "sinhvien1.tlu.edu.vn (Mode Test)",
    semesterId: 101,
    semester: "Học kỳ 1 (2026 - 2027)",
    periodId: 201,
    period: "Đợt 1 (Chính thức)",
    semesters: [
      {
        id: 101,
        code: "HK1_2026_2027",
        name: "Học kỳ 1 (2026 - 2027)",
        periods: [
          { id: 201, name: "Đợt 1 (Chính thức)" },
          { id: 202, name: "Đợt 2 (Bổ sung)" },
        ],
      },
      {
        id: 102,
        code: "HK2_2026_2027",
        name: "Học kỳ 2 (2026 - 2027)",
        periods: [
          { id: 203, name: "Đợt 1 (Chính thức)" },
        ],
      },
    ],
  },
  subjects: [
    {
      id: "SUB_A",
      name: "Môn học A",
      classes: [
        {
          id: "LOPA_01",
          code: "LOPA_01",
          name: "Lớp A - 01 (Môn học A)",
          enrolled: 45,
          capacity: 60,
          schedules: [
            { weeks: "1 -> 15 (08/09/2026 -> 20/12/2026)", time: "Thứ 2 : Tiết 1 -> Tiết 3", room: "Phòng A1", teacher: "Giáo viên A" },
            { weeks: "1 -> 15 (08/09/2026 -> 20/12/2026)", time: "Thứ 4 : Tiết 1 -> Tiết 3", room: "Phòng A1", teacher: "Giáo viên A" },
          ],
        },
        {
          id: "LOPA_02",
          code: "LOPA_02",
          name: "Lớp A - 02 (Môn học A)",
          enrolled: 60,
          capacity: 60,
          schedules: [
            { weeks: "1 -> 15 (08/09/2026 -> 20/12/2026)", time: "Thứ 3 : Tiết 7 -> Tiết 9", room: "Phòng A2", teacher: "Giáo viên B" },
          ],
        },
      ],
    },
    {
      id: "SUB_B",
      name: "Môn học B",
      classes: [
        {
          id: "LOPB_01",
          code: "LOPB_01",
          name: "Lớp B - 01 (Môn học B)",
          enrolled: 30,
          capacity: 50,
          schedules: [
            { weeks: "1 -> 15 (08/09/2026 -> 20/12/2026)", time: "Thứ 5 : Tiết 1 -> Tiết 3", room: "Phòng B1", teacher: "Giáo viên B" },
          ],
        },
        {
          id: "LOPB_02",
          code: "LOPB_02",
          name: "Lớp B - 02 (Môn học B)",
          enrolled: 58,
          capacity: 60,
          schedules: [
            { weeks: "1 -> 15 (08/09/2026 -> 20/12/2026)", time: "Thứ 2 : Tiết 1 -> Tiết 3", room: "Phòng B2", teacher: "Giáo viên C" },
          ],
        },
      ],
    },
    {
      id: "SUB_C",
      name: "Môn học C",
      classes: [
        {
          id: "LOPC_01",
          code: "LOPC_01",
          name: "Lớp C - 01 (Môn học C)",
          enrolled: 50,
          capacity: 50,
          schedules: [
            { weeks: "1 -> 15 (08/09/2026 -> 20/12/2026)", time: "Thứ 6 : Tiết 7 -> Tiết 9", room: "Phòng C1", teacher: "Giáo viên C" },
          ],
        },
        {
          id: "LOPC_02",
          code: "LOPC_02",
          name: "Lớp C - 02 (Môn học C)",
          enrolled: 25,
          capacity: 45,
          schedules: [
            { weeks: "1 -> 15 (08/09/2026 -> 20/12/2026)", time: "Thứ 3 : Tiết 4 -> Tiết 6", room: "Phòng C2", teacher: "Giáo viên D" },
          ],
        },
      ],
    },
    {
      id: "SUB_D",
      name: "Môn học D",
      classes: [
        {
          id: "LOPD_01",
          code: "LOPD_01",
          name: "Lớp D - 01 (Môn học D)",
          enrolled: 40,
          capacity: 40,
          schedules: [
            { weeks: "1 -> 15 (08/09/2026 -> 20/12/2026)", time: "Thứ 7 : Tiết 1 -> Tiết 3", room: "Phòng D1", teacher: "Giáo viên D" },
          ],
        },
        {
          id: "LOPD_02",
          code: "LOPD_02",
          name: "Lớp D - 02 (Môn học D)",
          enrolled: 18,
          capacity: 50,
          schedules: [
            { weeks: "1 -> 15 (08/09/2026 -> 20/12/2026)", time: "Thứ 7 : Tiết 4 -> Tiết 6", room: "Phòng D2", teacher: "Giáo viên E" },
          ],
        },
      ],
    },
    {
      id: "SUB_E",
      name: "Môn học E",
      classes: [
        {
          id: "LOPE_01",
          code: "LOPE_01",
          name: "Lớp E - 01 (Môn học E)",
          enrolled: 38,
          capacity: 50,
          schedules: [
            { weeks: "1 -> 15 (08/09/2026 -> 20/12/2026)", time: "Thứ 4 : Tiết 7 -> Tiết 9", room: "Phòng E1", teacher: "Giáo viên E" },
          ],
        },
      ],
    },
    {
      id: "SUB_F",
      name: "Môn học F",
      classes: [
        {
          id: "LOPF_01",
          code: "LOPF_01",
          name: "Lớp F - 01 (Môn học F)",
          enrolled: 28,
          capacity: 60,
          schedules: [
            { weeks: "1 -> 15 (08/09/2026 -> 20/12/2026)", time: "Thứ 6 : Tiết 1 -> Tiết 3", room: "Phòng F1", teacher: "Giáo viên F" },
          ],
        },
      ],
    },
  ],
  registeredIds: ["LOPA_01"],
};

function findTestClass(classId) {
  for (const subj of testState.subjects) {
    const cls = subj.classes.find((c) => c.id === classId || c.code === classId || c.name === classId);
    if (cls) return { subject: subj, cls };
  }
  return null;
}

function parseSlot(timeStr) {
  const m = timeStr.match(/Thứ\s*(\d+)\s*:\s*Tiết\s*(\d+)\s*->\s*Tiết\s*(\d+)/i);
  if (!m) return null;
  return { day: Number(m[1]), start: Number(m[2]), end: Number(m[3]) };
}

function hasTestConflict(cls) {
  if (cls.id === "LOPB_02") return true;
  const targetSlots = cls.schedules.map((s) => parseSlot(s.time)).filter(Boolean);
  for (const regId of testState.registeredIds) {
    if (regId === cls.id) continue;
    const found = findTestClass(regId);
    if (!found) continue;
    for (const s1 of targetSlots) {
      for (const rs of found.cls.schedules) {
        const s2 = parseSlot(rs.time);
        if (s2 && s1.day === s2.day && s1.start <= s2.end && s2.start <= s1.end) return true;
      }
    }
  }
  return false;
}

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 2e6) req.destroy();
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        resolve({});
      }
    });
    req.on("error", reject);
  });
}

async function resolveProxyContext(config, querySemesterId, queryPeriodId) {
  const [stuRes, semInfoRes, allSemRes] = await Promise.all([
    tluRequest(config, "GET", config.endpoints.student),
    tluRequest(config, "GET", config.endpoints.semesterInfo),
    tluRequest(config, "GET", config.endpoints.semestersAll),
  ]);

  const stu = assertTluOk(stuRes, "Lỗi lấy thông tin sinh viên");
  const semInfo = assertTluOk(semInfoRes, "Lỗi lấy thông tin học kỳ");
  const allSems = assertTluOk(allSemRes, "Lỗi lấy danh sách học kỳ") || [];

  const semesters = (Array.isArray(allSems) ? allSems : []).map((s) => ({
    id: s.id,
    code: s.semesterCode,
    name: s.semesterName,
    periods: (s.semesterRegisterPeriods || []).map((p) => ({
      id: p.id,
      name: p.name,
      start: p.startRegisterTimeString,
      end: p.endRegisterTimeString,
    })),
  }));

  const targetSemId = Number(querySemesterId || semInfo?.id || semesters[0]?.id || 0);
  const matchedSem = semesters.find((s) => s.id === targetSemId) || {
    id: semInfo?.id,
    code: semInfo?.semesterCode,
    name: semInfo?.semesterName,
    periods: (semInfo?.semesterRegisterPeriods || []).map((p) => ({ id: p.id, name: p.name })),
  };

  const periods = matchedSem.periods || [];
  const targetPeriodId = Number(queryPeriodId || periods[0]?.id || 0);
  const matchedPeriod = periods.find((p) => p.id === targetPeriodId) || periods[0] || { id: 0, name: "Chưa có đợt" };

  proxyCache.studentId = stu?.id ?? 0;
  proxyCache.semesterId = targetSemId;
  proxyCache.periodId = matchedPeriod.id;

  return {
    studentId: proxyCache.studentId,
    name: stu?.displayName || "",
    mssv: stu?.studentCode || "",
    portalUrl: new URL(config.targetBaseUrl).host,
    semesterId: targetSemId,
    semester: matchedSem.semesterName || matchedSem.name || matchedSem.code || "",
    periodId: matchedPeriod.id,
    period: matchedPeriod.name || "",
    semesters,
    periods,
  };
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url, `http://${req.headers.host}`);
  const pathname = reqUrl.pathname;

  try {
    if (pathname === "/api/config" && req.method === "GET") {
      return sendJson(res, 200, loadConfig());
    }

    if (pathname === "/api/config" && req.method === "POST") {
      const body = await readBody(req);
      const current = loadConfig();
      const updated = {
        ...current,
        mode: body.mode === "proxy" ? "proxy" : "test",
        targetBaseUrl: body.targetBaseUrl || current.targetBaseUrl,
        auth: { ...current.auth, ...(body.auth || {}) },
        endpoints: { ...current.endpoints, ...(body.endpoints || {}) },
      };
      saveConfig(updated);
      // Clear proxy cache on config change
      proxyCache.studentId = null;
      proxyCache.rawDtoById.clear();
      proxyCache.registeredDtoById.clear();
      return sendJson(res, 200, { ok: true, config: updated });
    }

    if (pathname === "/api/portal-info" && req.method === "GET") {
      const config = loadConfig();
      if (config.mode === "proxy") {
        const qSem = reqUrl.searchParams.get("semesterId");
        const qPer = reqUrl.searchParams.get("periodId");
        const ctx = await resolveProxyContext(config, qSem, qPer);
        return sendJson(res, 200, { ...ctx, fetchedAt: new Date().toTimeString().slice(0, 8) });
      }
      const qSem = Number(reqUrl.searchParams.get("semesterId"));
      const qPer = Number(reqUrl.searchParams.get("periodId"));
      const sem = testState.student.semesters.find((s) => s.id === qSem) || testState.student.semesters[0];
      const per = sem.periods.find((p) => p.id === qPer) || sem.periods[0];
      return sendJson(res, 200, {
        ...testState.student,
        semesterId: sem.id,
        semester: sem.name,
        periodId: per.id,
        period: per.name,
        periods: sem.periods,
        fetchedAt: new Date().toTimeString().slice(0, 8),
      });
    }

    if (pathname === "/api/courses" && req.method === "GET") {
      const config = loadConfig();
      if (config.mode === "proxy") {
        let studentId = Number(reqUrl.searchParams.get("studentId") || proxyCache.studentId || 0);
        let periodId = Number(reqUrl.searchParams.get("periodId") || proxyCache.periodId || 0);
        if (!studentId || !periodId) {
          const ctx = await resolveProxyContext(config, reqUrl.searchParams.get("semesterId"), reqUrl.searchParams.get("periodId"));
          studentId = ctx.studentId;
          periodId = ctx.periodId;
        } else {
          proxyCache.periodId = periodId;
        }

        if (!periodId) {
          return sendJson(res, 200, { fetchedAt: new Date().toTimeString().slice(0, 8), subjects: [], allowRegister: false });
        }

        const ep = `${config.endpoints.courses.replace(/\/+$/, "")}/${studentId}/${periodId}`;
        const raw = assertTluOk(await tluRequest(config, "GET", ep), "Lỗi tải danh sách lớp học");

        proxyCache.rawDtoById.clear();
        const vo = raw?.courseRegisterViewObject || raw || {};
        const regList = Array.isArray(vo.listSubjectRegistrationDtos) ? vo.listSubjectRegistrationDtos : [];

        const subjects = regList.map((subj) => {
          const classes = [];
          for (const dto of subj.courseSubjectDtos || []) {
            if (Array.isArray(dto.subCourseSubjects) && dto.subCourseSubjects.length > 0 && !(dto.numberLearningSkill > 0)) {
              for (const subDto of dto.subCourseSubjects) {
                classes.push(normalizeCourseDto(subDto, subj.subjectName, dto.displayName));
              }
            } else {
              classes.push(normalizeCourseDto(dto, subj.subjectName));
            }
          }
          return {
            id: String(subj.id),
            name: subj.subjectName || `Môn ${subj.id}`,
            hasParaSubject: Boolean(subj.hasParaSubject),
            paraSubjects: subj.paraSubjects || [],
            isForcedRegType: Boolean(subj.isForcedRegType),
            classes,
          };
        });

        return sendJson(res, 200, {
          fetchedAt: new Date().toTimeString().slice(0, 8),
          studentId: raw?.studentId ?? studentId,
          periodId: raw?.periodId ?? periodId,
          allowRegister: vo.allowRegister,
          isAllowUnRegister: vo.isAllowUnRegister,
          startDate: vo.startDateString || "",
          endDate: vo.endDateString || "",
          subjects,
        });
      }

      const subjects = testState.subjects.map((subj) => ({
        ...subj,
        classes: subj.classes.map((cls) => ({
          ...cls,
          full: cls.enrolled >= cls.capacity,
          conflict: hasTestConflict(cls),
          registered: testState.registeredIds.includes(cls.id),
        })),
      }));
      return sendJson(res, 200, { fetchedAt: new Date().toTimeString().slice(0, 8), allowRegister: true, subjects });
    }

    if (pathname === "/api/registered" && req.method === "GET") {
      const config = loadConfig();
      if (config.mode === "proxy") {
        let semesterId = Number(reqUrl.searchParams.get("semesterId") || proxyCache.semesterId || 0);
        if (!semesterId) {
          const ctx = await resolveProxyContext(config);
          semesterId = ctx.semesterId;
        }
        const ep = `${config.endpoints.registered.replace(/\/+$/, "")}/${semesterId}`;
        const raw = assertTluOk(await tluRequest(config, "GET", ep), "Lỗi tải kết quả đăng ký");
        proxyCache.registeredDtoById.clear();

        const items = (Array.isArray(raw) ? raw : [])
          .filter((item) => item && item.courseSubject && item.subjectStatus !== -4)
          .map((item) => {
            const cs = item.courseSubject;
            const id = String(cs.id);
            proxyCache.registeredDtoById.set(id, cs);
            return {
              id,
              code: cs.shortCode || cs.code || id,
              name: cs.displayName || item.subjectCode || item.subjectName || id,
              enrolled: Number(cs.numberStudent ?? 0),
              capacity: Number(cs.maxStudent ?? 0),
              schedules: normalizeTimetables(cs.timetables),
            };
          });

        return sendJson(res, 200, { items });
      }

      const items = testState.registeredIds
        .map((id) => findTestClass(id))
        .filter(Boolean)
        .map(({ cls }) => cls);
      return sendJson(res, 200, { items });
    }

    if (pathname === "/api/register" && req.method === "POST") {
      const body = await readBody(req);
      const config = loadConfig();
      if (config.mode === "proxy") {
        const studentId = Number(body.studentId || proxyCache.studentId || 0);
        const periodId = Number(body.periodId || proxyCache.periodId || 0);
        const dto = proxyCache.rawDtoById.get(String(body.classId));
        if (!studentId || !periodId || !dto) {
          return sendJson(res, 400, {
            status: "error",
            message: "Thiếu dữ liệu DTO lớp học phần (hãy bấm 'Tải lại danh sách Lớp học' trước).",
          });
        }
        const ep = `${config.endpoints.register.replace(/\/+$/, "")}/${studentId}/${periodId}`;
        const raw = assertTluOk(await tluRequest(config, "POST", ep, dto), "Lỗi gửi đăng ký");
        const mapped = mapRegisterResult(raw, dto.displayName || body.classId, dto.shortCode || dto.code);
        return sendJson(res, 200, { ...mapped, classId: String(dto.id), raw });
      }

      const found = findTestClass(body.classId);
      if (!found) return sendJson(res, 404, { status: "error", message: "Không tìm thấy lớp học phần." });
      const { cls } = found;
      if (testState.registeredIds.includes(cls.id)) {
        return sendJson(res, 200, { status: "success", classId: cls.id, message: `Bạn đã đăng ký thành công lớp học phần ${cls.name}` });
      }
      if (hasTestConflict(cls)) {
        return sendJson(res, 200, { status: "conflict", classId: cls.id, message: "Lớp học phần này bị trùng lịch với một lớp học phần bạn đã đăng ký.!" });
      }
      if (cls.enrolled >= cls.capacity) {
        return sendJson(res, 200, { status: "full", classId: cls.id, message: `${cls.name}: đã FULL.` });
      }
      cls.enrolled += 1;
      testState.registeredIds.push(cls.id);
      return sendJson(res, 200, { status: "success", classId: cls.id, message: `Bạn đã đăng ký thành công lớp học phần ${cls.name}` });
    }

    if (pathname === "/api/unregister" && req.method === "POST") {
      const body = await readBody(req);
      const config = loadConfig();
      if (config.mode === "proxy") {
        const studentId = Number(body.studentId || proxyCache.studentId || 0);
        const periodId = Number(body.periodId || proxyCache.periodId || 0);
        const dto = proxyCache.registeredDtoById.get(String(body.classId)) || proxyCache.rawDtoById.get(String(body.classId));
        if (!studentId || !periodId || !dto) {
          return sendJson(res, 400, {
            status: "error",
            message: "Không tìm thấy thông tin lớp để hủy (hãy tải lại kết quả đăng ký).",
          });
        }
        const ep = `${config.endpoints.unregister.replace(/\/+$/, "")}/${studentId}/${periodId}`;
        const raw = assertTluOk(await tluRequest(config, "DELETE", ep, dto), "Lỗi hủy lớp học");
        return sendJson(res, 200, { ok: raw?.status !== -8, message: raw?.message || "Đã gửi yêu cầu hủy lớp", raw });
      }

      const idx = testState.registeredIds.indexOf(body.classId);
      if (idx > -1) {
        testState.registeredIds.splice(idx, 1);
        const found = findTestClass(body.classId);
        if (found && found.cls.enrolled > 0) found.cls.enrolled -= 1;
      }
      return sendJson(res, 200, { ok: true, message: "Đã hủy lớp học phần thành công." });
    }

    const safePath = pathname === "/" ? "/index.html" : pathname;
    const filePath = path.join(PUBLIC_DIR, safePath);
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      return res.end("Not Found");
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    const code = err.statusCode || 500;
    sendJson(res, code, { error: err.message || "Internal Server Error" });
  }
});

const config = loadConfig();
const PORT = Number(process.env.PORT || config.port || 3000);
server.listen(PORT, () => {
  console.log(`TLU DKMH Tool running at http://localhost:${PORT} (mode: ${config.mode})`);
});
