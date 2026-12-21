import axios from "axios";

/*
 * In the browser, calls go to the same site the page came from.
 * On the server (server components), NEXT_PUBLIC_API_URL is used.
 *
 * Authentication is handled by the httpOnly "token" cookie, which the
 * browser sends automatically (withCredentials). JavaScript never reads
 * the token itself, so an injected script cannot steal it.
 */
const baseURL =
  typeof window !== "undefined"
    ? `${window.location.origin}/api`
    : process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000/api";

export const axiosInstance = axios.create({
  baseURL,
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
});

const fetchData = {
  get: async (url: string, params = {}) => {
    try {
      return await axiosInstance.get(url, { params });
    } catch (error) {
      console.error(`GET ${url} failed`);
      throw error;
    }
  },
  post: async (url: string, data = {}) => {
    try {
      // Never log `data` here: it can contain passwords.
      return await axiosInstance.post(url, data);
    } catch (error) {
      console.error(`POST ${url} failed`);
      throw error;
    }
  },
};

export default fetchData;
