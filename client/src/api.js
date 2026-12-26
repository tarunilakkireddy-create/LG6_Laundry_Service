const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/$/, '');
const SUPPORT_EMAIL = import.meta.env.VITE_SUPPORT_EMAIL || '';

export async function api(path, options = {}) {
  const { token, headers, responseType, ...requestOptions } = options;
  const body = requestOptions.body;
  const serializedBody = body && typeof body === 'object' && !(body instanceof FormData)
    ? JSON.stringify(body)
    : body;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...requestOptions,
      ...(serializedBody !== undefined ? { body: serializedBody } : {}),
      headers: {
        ...(body && !(body instanceof FormData) && typeof body === 'object'
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers
      }
    });
  } catch (error) {
    throw new Error(`Cannot reach the API at ${API_BASE}. Confirm the backend is running and that browser requests are allowed. ${error.message}`);
  }

  if (response.status === 401 && token) {
    localStorage.removeItem('lg6_token');
    window.dispatchEvent(new Event('lg6:auth-invalid'));
  }

  if (responseType === 'blob') {
    if (!response.ok) {
      const errorBody = await response.json().catch(() => ({}));
      throw new Error(errorBody.message || `Request failed (${response.status})`);
    }
    return response.blob();
  }

  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.success === false) {
    const error = new Error(payload.message || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

export const getData = (payload) => payload?.data;
export { API_BASE, SUPPORT_EMAIL };
