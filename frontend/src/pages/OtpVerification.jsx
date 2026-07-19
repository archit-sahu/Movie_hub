import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import toast from "react-hot-toast";
import { useAuthStore } from "../store/authStore";

const OtpVerification = () => {
  const navigate = useNavigate();
  const [otp, setOtp] = useState("");
  const {
    otpContext,
    verifyOtp,
    resendOtp,
    clearOtpContext,
    isLoading,
    error,
  } = useAuthStore();

  useEffect(() => {
    if (!otpContext) {
      navigate("/signin");
    }
  }, [navigate, otpContext]);

  if (!otpContext) {
    return null;
  }

  const handleVerify = async (e) => {
    e.preventDefault();

    try {
      const { message } = await verifyOtp(otp);
      toast.success(message);
      navigate("/");
    } catch (verifyError) {
      console.log(verifyError);
    }
  };

  const handleResend = async () => {
    try {
      const { message } = await resendOtp();
      toast.success(message);
    } catch (resendError) {
      console.log(resendError);
    }
  };

  const handleBackToSignIn = () => {
    clearOtpContext();
    navigate("/signin");
  };

  return (
    <div
      className="min-h-screen bg-cover bg-center bg-no-repeat px-4 md:px-8 py-5"
      style={{
        backgroundImage:
          "linear-gradient(rgba(0,0,0,0.5), rgba(0,0,0,0.5)), url('/background_banner.jpg')",
      }}
    >
      <div className="max-w-[450px] w-full bg-black bg-opacity-75 rounded px-8 py-14 mx-auto mt-8 text-white">
        <h1 className="text-3xl font-medium mb-4">Verify OTP</h1>
        <p className="text-sm text-gray-300 leading-6">
          Enter the 6-digit code sent to <span className="text-white">{otpContext.email}</span>.
        </p>

        <form onSubmit={handleVerify} className="flex flex-col space-y-4 mt-8">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
            placeholder="Enter OTP"
            className="w-full h-[50px] bg-[#333] text-white rounded px-5 text-base tracking-[0.4em]"
          />

          {error && <p className="text-red-500 text-sm">{error}</p>}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full bg-[#e50914] text-white py-2 rounded text-base hover:opacity-90 cursor-pointer disabled:opacity-60"
          >
            Verify
          </button>
        </form>

        <div className="mt-6 flex items-center justify-between gap-4 text-sm">
          <button
            type="button"
            onClick={handleResend}
            disabled={isLoading}
            className="text-white hover:underline cursor-pointer disabled:opacity-60"
          >
            Resend OTP
          </button>

          <button
            type="button"
            onClick={handleBackToSignIn}
            className="text-gray-300 hover:text-white cursor-pointer"
          >
            Back to Sign In
          </button>
        </div>
      </div>
    </div>
  );
};

export default OtpVerification;
