// Shared API endpoint resolver for backend-required React projects.
// Uses VITE_API_BASE_URL (or ?api=... query param) when deployed against the
// NodeJS Cloud Run gateway; falls back to localhost:5000 only during local dev;
// otherwise enables interactive browser Sandbox mode on GitHub Pages.

export function sanitizeApiUrl(raw) {
  if (!raw || typeof raw !== "string") return "";
  try {
    const parsed = new URL(raw.trim());
    if (parsed.username || parsed.password) return "";
    const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol === "https:" || (parsed.protocol === "http:" && isLocal)) {
      return (parsed.origin + parsed.pathname).replace(/\/+$/, "");
    }
  } catch (_) {}
  return "";
}

export function getApiBaseUrl() {
  if (typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const qApi = sanitizeApiUrl(params.get("api"));
    if (qApi) {
      try {
        window.sessionStorage.setItem("react_showcase_api_url", qApi);
      } catch (_) {}
      return qApi;
    }
    try {
      const saved = sanitizeApiUrl(window.sessionStorage.getItem("react_showcase_api_url"));
      if (saved) return saved;
    } catch (_) {}
  }

  const envRaw =
    typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_BASE_URL
      ? String(import.meta.env.VITE_API_BASE_URL)
      : "";
  const envUrl = sanitizeApiUrl(envRaw);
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
