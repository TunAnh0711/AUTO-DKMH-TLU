const ApiClient = {
  async request(url, options = {}) {
    const res = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || data.message || `HTTP ${res.status}`);
    }
    return data;
  },

  getConfig() {
    return this.request("/api/config");
  },

  saveConfig(payload) {
    return this.request("/api/config", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  getPortalInfo(params = {}) {
    const qs = new URLSearchParams();
    if (params.semesterId) qs.set("semesterId", params.semesterId);
    if (params.periodId) qs.set("periodId", params.periodId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request(`/api/portal-info${suffix}`);
  },

  getCourses(params = {}) {
    const qs = new URLSearchParams();
    if (params.studentId) qs.set("studentId", params.studentId);
    if (params.semesterId) qs.set("semesterId", params.semesterId);
    if (params.periodId) qs.set("periodId", params.periodId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request(`/api/courses${suffix}`);
  },

  getRegistered(params = {}) {
    const qs = new URLSearchParams();
    if (params.semesterId) qs.set("semesterId", params.semesterId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return this.request(`/api/registered${suffix}`);
  },

  registerClass(payload) {
    return this.request("/api/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  unregisterClass(payload) {
    return this.request("/api/unregister", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};
