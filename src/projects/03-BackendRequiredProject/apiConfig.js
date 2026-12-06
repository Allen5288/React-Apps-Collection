// Shared API endpoint resolver for backend-required React projects.
// Uses VITE_API_BASE_URL (or ?api=... query param) when deployed against the
// NodeJS Cloud Run gateway; falls back to localhost:5000 only during local dev;
// otherwise enables interactive browser Sandbox mode on GitHub Pages.

export function getApiBaseUrl() {
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const qApi = params.get("api");
    if (qApi) {
      const cleaned = qApi.trim().replace(/\/+$/, "");
      try {
        window.sessionStorage.setItem("react_showcase_api_url", cleaned);
      } catch (_) {}
      return cleaned;
    }
    try {
      const saved = window.sessionStorage.getItem("react_showcase_api_url");
      if (saved) return saved.replace(/\/+$/, "");
    } catch (_) {}
  }

  const envUrl =
    typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL).trim().replace(/\/+$/, "")
      : "";
  if (envUrl) return envUrl;

  if (
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
  ) {
    return "http://localhost:5000";
  }

  return "";
}

export function isSandboxMode() {
  return !getApiBaseUrl();
}
