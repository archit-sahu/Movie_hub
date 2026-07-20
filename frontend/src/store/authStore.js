import { create } from "zustand";
import axios from "axios";

axios.defaults.withCredentials = true;

const API_URL = "https://movie-hub-l8kx.onrender.com/api";

export const useAuthStore = create((set) => ({
  // initial states
  user: null,
  isLoading: false,
  error: null,
  message: null,
  fetchingUser: true,
  otpContext: null,
  devOtp: null,

  // functions

  signup: async (username, email, password) => {
    set({ isLoading: true, message: null, error: null });

    try {
      const response = await axios.post(`${API_URL}/signup`, {
        username,
        email,
        password,
      });

      const { message, purpose, devOtp } = response.data;

      set({
        isLoading: false,
        message,
        otpContext: {
          username,
          email,
          purpose,
        },
        devOtp: devOtp || null,
      });

      return response.data;
    } catch (error) {
      set({
        isLoading: false,
        error: error.response?.data?.message || "Error Signing up",
      });

      throw error;
    }
  },

  login: async (username, password) => {
    set({ isLoading: true, message: null, error: null });

    try {
      const response = await axios.post(`${API_URL}/login`, {
        username,
        password,
      });

      const { message, email, purpose, devOtp } = response.data;

      set({
        message,
        isLoading: false,
        otpContext: {
          username,
          email,
          purpose,
        },
        devOtp: devOtp || null,
      });

      return response.data;
    } catch (error) {
      set({
        isLoading: false,
        error: error.response?.data?.message || "Error logging in",
      });

      throw error;
    }
  },

  verifyOtp: async (otp) => {
    set({ isLoading: true, error: null, message: null });

    try {
      const otpContext = useAuthStore.getState().otpContext;

      if (!otpContext) {
        throw new Error("No pending OTP verification found.");
      }

      const response = await axios.post(`${API_URL}/verify-otp`, {
        email: otpContext.email,
        purpose: otpContext.purpose,
        otp,
      });

      set({
        user: response.data.user,
        message: response.data.message,
        isLoading: false,
        otpContext: null,
        devOtp: null,
      });

      return response.data;
    } catch (error) {
      set({
        isLoading: false,
        error: error.response?.data?.message || error.message || "Error verifying OTP",
      });

      throw error;
    }
  },

  resendOtp: async () => {
    set({ isLoading: true, error: null, message: null });

    try {
      const otpContext = useAuthStore.getState().otpContext;

      if (!otpContext) {
        throw new Error("No pending OTP verification found.");
      }

      const response = await axios.post(`${API_URL}/resend-otp`, {
        email: otpContext.email,
        purpose: otpContext.purpose,
      });

      set((state) => ({
        isLoading: false,
        message: response.data.message,
        devOtp: response.data.devOtp || null,
        otpContext: {
          ...state.otpContext,
          purpose: response.data.purpose || state.otpContext?.purpose,
        },
      }));

      return response.data;
    } catch (error) {
      set({
        isLoading: false,
        error: error.response?.data?.message || error.message || "Error resending OTP",
      });

      throw error;
    }
  },

  fetchUser: async () => {
    set({ fetchingUser: true, error: null });

    try {
      const response = await axios.get(`${API_URL}/fetch-user`);
      set({ user: response.data.user, fetchingUser: false });
    } catch {
      set({
        fetchingUser: false,
        error: null,
        user: null,
      });
    }
  },

  logout: async () => {
    set({ isLoading: true, error: null, message: null });

    try {
      const response = await axios.post(`${API_URL}/logout`);
      const { message } = response.data;
      set({
        message,
        isLoading: false,
        user: null,
        error: null,
        otpContext: null,
        devOtp: null,
      });

      return { message };
    } catch (error) {
      set({
        isLoading: false,
        error: error.response.data.message || "Error logging out",
      });

      throw error;
    }
  },

  clearOtpContext: () => set({ otpContext: null, devOtp: null, error: null }),
}));
