import axios from 'axios';

// Use same-origin API path by default to avoid CSP/connect-src blocks
const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

const client = axios.create({
  baseURL,
  withCredentials: true, // sends the httpOnly session cookie — required for every authenticated request
  timeout: 15000,
});

// Unwrap the backend's { error: { message, code } } shape into a plain Error
// so components can just do `catch (err) { setError(err.message) }`.
client.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error.response?.data?.error?.message || error.message || 'Something went wrong.';
    const code = error.response?.data?.error?.code;
    const wrapped = new Error(message);
    wrapped.code = code;
    wrapped.status = error.response?.status;
    return Promise.reject(wrapped);
  }
);

export default client;
