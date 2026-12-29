const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

let unauthorizedHandler = null;
const imageCache = new Map();

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export function clearImageCache() {
  for (const url of imageCache.values()) {
    URL.revokeObjectURL(url);
  }
  imageCache.clear();
}

async function parseErrorDetail(res) {
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      const data = await res.json();
      if (typeof data.detail === "string") return data.detail;
      if (Array.isArray(data.detail)) {
        return data.detail.map((item) => item.msg || String(item)).join("; ");
      }
      return JSON.stringify(data);
    } catch {
      return `Request failed (${res.status})`;
    }
  }
  const text = await res.text();
  return text || `Request failed (${res.status})`;
}

async function request(path, { method = "GET", token, body, isForm = false, responseType = "json" } = {}) {
  const headers = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  let payload;
  if (body !== undefined) {
    if (isForm) {
      payload = body;
    } else {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body);
    }
  }

  let res;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: payload,
    });
  } catch {
    const target = API_BASE || "http://127.0.0.1:8000 (via /api proxy)";
    throw new ApiError(
      `Cannot reach the server at ${target}. Make sure "uvicorn backend.main:app --port 8000" is running.`,
      0
    );
  }

  if (res.status === 401 && token && unauthorizedHandler) {
    unauthorizedHandler("Your session ended. Please log in again.");
    throw new ApiError("Your session ended. Please log in again.", 401);
  }

  if (!res.ok) {
    const message = await parseErrorDetail(res);
    throw new ApiError(message, res.status);
  }

  if (responseType === "text") return res.text();
  if (responseType === "blob") return res.blob();
  return res.json();
}

export async function fetchImageUrl(path, token) {
  const cacheKey = `${token || ""}:${path}`;
  if (imageCache.has(cacheKey)) {
    return imageCache.get(cacheKey);
  }
  const blob = await request(path, { token, responseType: "blob" });
  const objectUrl = URL.createObjectURL(blob);
  imageCache.set(cacheKey, objectUrl);
  return objectUrl;
}

export const api = {
  health: () => request("/api/health"),

  login: (username, password) =>
    request("/api/login", {
      method: "POST",
      body: { username, password },
    }),

  register: (username, password) =>
    request("/api/register", {
      method: "POST",
      body: { username, password },
    }),

  resetPassword: (username, newPassword) =>
    request("/api/reset-password", {
      method: "POST",
      body: { username, new_password: newPassword },
    }),

  me: (token) => request("/api/me", { token }),

  getPatient: (patientId, token) =>
    request(`/api/patients/${encodeURIComponent(patientId.trim())}`, { token }),

  listPatients: (token) => request("/api/patients", { token }),

  savePatient: (patientId, body, token) =>
    request(patientId ? `/api/patients/${encodeURIComponent(patientId)}` : "/api/patients", {
      method: patientId ? "PUT" : "POST",
      token,
      body,
    }),

  getTimeline: (patientId, token) =>
    request(`/api/patients/${encodeURIComponent(patientId)}/timeline`, { token }),

  addVisit: (patientId, body, token) =>
    request(`/api/patients/${encodeURIComponent(patientId)}/visits`, { method: "POST", token, body }),

  createCase: ({ patientId, symptoms, mode, file }, token) => {
    const form = new FormData();
    form.append("patient_id", patientId.trim());
    form.append("symptoms", symptoms || "");
    form.append("mode", mode);
    form.append("file", file, file.name);
    return request("/api/cases", {
      method: "POST",
      token,
      body: form,
      isForm: true,
    });
  },

  listCases: (token) => request("/api/cases", { token }),

  getCase: (caseId, token) => request(`/api/cases/${caseId}`, { token }),

  saveDecision: (caseId, { decision, note }, token) =>
    request(`/api/cases/${caseId}/decision`, {
      method: "POST",
      token,
      body: { decision, note },
    }),

  compareCase: (caseId, token) =>
    request(`/api/cases/${caseId}/compare`, { token }),

  getCaseReport: (caseId, token) =>
    request(`/api/cases/${caseId}/report`, { token, responseType: "text" }),

  listUsers: (token) => request("/api/users", { token }),

  createUser: ({ username, password, role }, token) =>
    request("/api/users", {
      method: "POST",
      token,
      body: { username, password, role },
    }),

  setUserActive: (userId, active, token) =>
    request(`/api/users/${userId}/active`, {
      method: "POST",
      token,
      body: { active },
    }),
};
