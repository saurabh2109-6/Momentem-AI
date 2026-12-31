import axios from 'axios';

// Create Axios client pointing to NestJS API gateway
export const api = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api',
  withCredentials: true, // Send cookies in cross-origin requests
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor to attach bearer token from localStorage
api.interceptors.request.use(
  (config) => {
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('momentum_token');
      if (token) {
        config.headers['Authorization'] = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let isRefreshing = false;
let failedQueue: any[] = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// Response interceptor to handle access token expiration and transparent token refresh rotation
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const requestUrl = originalRequest?.url || '';
    const isAuthEndpoint =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/otp/') ||
      requestUrl.includes('/auth/refresh') ||
      requestUrl.includes('/auth/logout');

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthEndpoint
    ) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers['Authorization'] = `Bearer ${token}`;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const storedRefreshToken =
          typeof window !== 'undefined'
            ? localStorage.getItem('momentum_refresh_token')
            : null;
        // Send stored refresh token as fallback alongside HTTP-only cookie
        const response = await axios.post(
          `${api.defaults.baseURL}/auth/refresh`,
          storedRefreshToken ? { refreshToken: storedRefreshToken } : {},
          { withCredentials: true }
        );
        const { accessToken, refreshToken: newRefreshToken } = response.data;

        if (typeof window !== 'undefined') {
          if (accessToken) {
            localStorage.setItem('momentum_token', accessToken);
          }
          if (newRefreshToken) {
            localStorage.setItem('momentum_refresh_token', newRefreshToken);
          }
        }

        // Set default Authorization header
        api.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
        originalRequest.headers['Authorization'] = `Bearer ${accessToken}`;

        processQueue(null, accessToken);
        return api(originalRequest);
      } catch (refreshError: any) {
        processQueue(refreshError, null);
        // Only clear tokens and redirect on explicit auth rejection (401/403),
        // not transient network errors, timeouts, or 5xx cold-start glitches
        const status = refreshError?.response?.status;
        if (typeof window !== 'undefined' && (status === 401 || status === 403)) {
          localStorage.removeItem('momentum_token');
          localStorage.removeItem('momentum_refresh_token');
          localStorage.removeItem('momentum_user');
          if (window.location.pathname !== '/auth') {
            window.location.href = '/auth';
          }
        }
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

// Lightweight in-memory cache + in-flight deduplication for /profile/me
// Prevents UnifiedSidebar, StudyMateShell, and pages from triple-fetching on navigation.
let cachedProfile: { data: any; ts: number } | null = null;
let profileInFlight: Promise<any> | null = null;
const PROFILE_CACHE_TTL_MS = 20_000;

export function invalidateProfileCache(): void {
  cachedProfile = null;
}

export async function getProfileMeCached(force = false): Promise<{ data: any }> {
  if (!force && cachedProfile && Date.now() - cachedProfile.ts < PROFILE_CACHE_TTL_MS) {
    return { data: cachedProfile.data };
  }
  if (!force && profileInFlight) {
    const data = await profileInFlight;
    return { data };
  }
  profileInFlight = api
    .get('/profile/me')
    .then((res) => {
      cachedProfile = { data: res.data, ts: Date.now() };
      return res.data;
    })
    .finally(() => {
      profileInFlight = null;
    });
  const data = await profileInFlight;
  return { data };
}
