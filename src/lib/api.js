const API_BASE = '/api';

async function request(endpoint, options = {}) {
  const { method = 'GET', body, headers = {} } = options;

  const config = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
    credentials: 'include',
  };

  if (body && method !== 'GET') {
    config.body = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE}${endpoint}`, config);
  const data = await response.json();

  if (response.status === 401 && !endpoint.startsWith('/auth/')) {
    window.dispatchEvent(new Event('session-expired'));
  }
  if (!response.ok) {
    throw new ApiError(data.error || '요청 처리 중 오류가 발생했습니다.', response.status, data);
  }

  return data;
}

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

// Auth
export const authApi = {
  register: (data) => request('/auth/register', { method: 'POST', body: data }),
  login: (data) => request('/auth/login', { method: 'POST', body: data }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),
  changePassword: (data) => request('/auth/password', { method: 'PUT', body: data }),
};

// Admin
export const adminApi = {
  listUsers: () => request('/admin/users'),
  approveUser: (id) => request(`/admin/users/${id}/approve`, { method: 'PUT' }),
  rejectUser: (id) => request(`/admin/users/${id}/reject`, { method: 'PUT' }),
  changeRole: (id, role) => request(`/admin/users/${id}/role`, { method: 'PUT', body: { role } }),
  deleteUser: (id) => request(`/admin/users/${id}`, { method: 'DELETE' }),
};

// Prompts
export const promptApi = {
  list: (params) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/prompts${qs ? '?' + qs : ''}`);
  },
  get: (id) => request(`/prompts/${id}`),
  create: (data) => request('/prompts', { method: 'POST', body: data }),
  update: (id, data) => request(`/prompts/${id}`, { method: 'PUT', body: data }),
  delete: (id) => request(`/prompts/${id}`, { method: 'DELETE' }),
  // Versions
  listVersions: (id) => request(`/prompts/${id}/versions`),
  commitVersion: (id, data) => request(`/prompts/${id}/versions`, { method: 'POST', body: data }),
  getVersion: (promptId, versionId) => request(`/prompts/${promptId}/versions/${versionId}`),
  rollback: (promptId, versionId) => request(`/prompts/${promptId}/rollback/${versionId}`, { method: 'POST' }),
  // Folders
  listFolders: () => request('/prompts/folders/list'),
  createFolder: (data) => request('/prompts/folders', { method: 'POST', body: data }),
};

// Config
export const configApi = {
  get: () => request('/config'),
};

// Health
export const healthApi = {
  check: () => request('/health'),
};

export default request;
