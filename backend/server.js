import express from "express";
import { connectToDB } from "./config/db.js";
import dotenv from "dotenv";
import User from "./models/user.model.js";
import bcryptjs from "bcryptjs";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";
import cors from "cors";
import crypto from "crypto";
import nodemailer from "nodemailer";
import { GoogleGenerativeAI } from "@google/generative-ai";

dotenv.config();

const app = express();

const PORT = process.env.PORT || 5000;
const OTP_EXPIRY_IN_MINUTES = 10;
const OTP_RESEND_COOLDOWN_IN_MS = 60 * 1000;
const aiClient = process.env.GOOGLE_GENAI_API_KEY
  ? new GoogleGenerativeAI(process.env.GOOGLE_GENAI_API_KEY)
  : null;
const aiModelNames = ["gemini-3-flash-preview"];

const transporter =
  process.env.SMTP_HOST && process.env.SMTP_PORT
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT),
        secure: String(process.env.SMTP_SECURE).toLowerCase() === "true",
        auth:
          process.env.SMTP_USER && process.env.SMTP_PASS
            ? {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS,
              }
            : undefined,
      })
    : null;

const generateOtp = () => crypto.randomInt(100000, 1000000).toString();

const hashOtp = (otp) =>
  crypto.createHash("sha256").update(otp).digest("hex");

const issueAuthCookie = (userId, res) => {
  const token = jwt.sign({ id: userId }, process.env.JWT_SECRET, {
    expiresIn: "7d",
  });

  res.cookie("token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: process.env.NODE_ENV === "production" ? "strict" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
};

const sendOtpEmail = async ({ email, username, otp, purpose }) => {
  const subject =
    purpose === "signup"
      ? "Verify your AIFlix account"
      : "Your AIFlix login verification code";

  const actionText =
    purpose === "signup"
      ? "complete your account verification"
      : "finish signing in";

  if (!transporter) {
    console.log(`OTP for ${email} (${purpose}): ${otp}`);
    return;
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: email,
    subject,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; color: #111827;">
        <h2 style="color: #e50914;">AIFlix Verification</h2>
        <p>Hi ${username},</p>
        <p>Use this one-time password to ${actionText}:</p>
        <div style="font-size: 32px; font-weight: bold; letter-spacing: 8px; margin: 24px 0; color: #e50914;">
          ${otp}
        </div>
        <p>This code expires in ${OTP_EXPIRY_IN_MINUTES} minutes.</p>
        <p>If you did not request this, you can safely ignore this email.</p>
      </div>
    `,
  });
};

const createAndSendOtp = async (userDoc, purpose) => {
  const now = new Date();

  if (
    userDoc.otpLastSentAt &&
    now.getTime() - userDoc.otpLastSentAt.getTime() < OTP_RESEND_COOLDOWN_IN_MS
  ) {
    const secondsLeft = Math.ceil(
      (OTP_RESEND_COOLDOWN_IN_MS -
        (now.getTime() - userDoc.otpLastSentAt.getTime())) /
        1000
    );

    throw new Error(`Please wait ${secondsLeft}s before requesting another OTP.`);
  }

  const otp = generateOtp();

  userDoc.otpCodeHash = hashOtp(otp);
  userDoc.otpExpiresAt = new Date(
    now.getTime() + OTP_EXPIRY_IN_MINUTES * 60 * 1000
  );
  userDoc.otpPurpose = purpose;
  userDoc.otpLastSentAt = now;

  await userDoc.save();
  await sendOtpEmail({
    email: userDoc.email,
    username: userDoc.username,
    otp,
    purpose,
  });

  return otp;
};

const getOtpDebugPayload = (otp) =>
  process.env.NODE_ENV === "production" ? {} : { devOtp: otp };

const getAIErrorMessage = (error) => {
  const status = error?.status || error?.code;
  const message =
    error?.errorDetails?.[0]?.reason ||
    error?.message ||
    "Unable to fetch AI recommendations right now.";

  if (status === 429 || /quota|rate limit|resource exhausted/i.test(message)) {
    return "Gemini quota is exhausted or rate-limited. Please try again later.";
  }

  if (status === 401 || /api key|permission|unauth/i.test(message)) {
    return "Gemini API key is invalid or missing required permissions.";
  }

  return message;
};

// Middlewares

app.use(express.json());
app.use(cookieParser());
console.log("CLIENT_URL =", process.env.CLIENT_URL);
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));

app.get("/", (req, res) => {
  res.send("Subscribe To My Channel!");
});

app.post("/api/ai-recommendations", async (req, res) => {
  const { prompt } = req.body;

  try {
    if (!prompt || typeof prompt !== "string") {
      return res.status(400).json({ message: "A valid prompt is required." });
    }

    if (!aiClient) {
      return res.status(500).json({
        message: "Google Generative AI is not configured on the server.",
      });
    }

    let lastError = null;

    for (const modelName of aiModelNames) {
      try {
        const model = aiClient.getGenerativeModel({ model: modelName });
        const result = await model.generateContent(prompt);
        const text = result?.response?.text()?.trim() || "";

        if (!text) {
          throw new Error("Empty response received from Gemini.");
        }

        return res.status(200).json({ data: text });
      } catch (error) {
          lastError = error;

          console.log("========== GEMINI ERROR ==========");
          console.log("Model:", modelName);
          console.log("Message:", error.message);
          console.log("Status:", error.status);
          console.log("Details:", error.errorDetails);
          console.log(error);
          console.log("=================================");
      }
    }

    return res.status(502).json({
      message: getAIErrorMessage(lastError),
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message || "Unable to fetch AI recommendations right now.",
    });
  }
});

app.post("/api/signup", async (req, res) => {
  const { username, email, password } = req.body;

  try {
    if (!username || !email || !password) {
      throw new Error("All fields are required!");
    }

    const emailExists = await User.findOne({ email });

    if (emailExists) {
      return res.status(400).json({ message: "User already exists." });
    }

    const usernameExists = await User.findOne({ username });

    if (usernameExists) {
      return res
        .status(400)
        .json({ message: "Username is taken, try another name." });
    }

    const hashedPassword = await bcryptjs.hash(password, 10);

    const userDoc = await User.create({
      username,
      email,
      password: hashedPassword,
    });

    const otp = await createAndSendOtp(userDoc, "signup");

    return res
      .status(200)
      .json({
        message: "Account created. Enter the OTP sent to your email to continue.",
        email: userDoc.email,
        username: userDoc.username,
        purpose: "signup",
        ...getOtpDebugPayload(otp),
      });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

app.post("/api/login", async (req, res) => {
  const { username, password } = req.body;

  try {
    if (!username || !password) {
      return res.status(400).json({ message: "Username and password are required." });
    }

    const userDoc = await User.findOne({ username });
    if (!userDoc) {
      return res.status(400).json({ message: "Invalid credentials." });
    }

    const isPasswordValid = await bcryptjs.compare(
      password,
      userDoc.password
    );
    if (!isPasswordValid) {
      return res.status(400).json({ message: "Invalid credentials." });
    }

    const purpose = userDoc.isVerified ? "login" : "signup";
    const otp = await createAndSendOtp(userDoc, purpose);

    return res
      .status(200)
      .json({
        message: userDoc.isVerified
          ? "OTP sent to your email."
          : "Your account still needs verification. Enter the OTP sent to your email.",
        email: userDoc.email,
        username: userDoc.username,
        purpose,
        ...getOtpDebugPayload(otp),
      });
  } catch (error) {
    console.log("Error Logging in: ", error.message);
    res.status(400).json({ message: error.message });
  }
});

app.post("/api/verify-otp", async (req, res) => {
  const { email, otp, purpose } = req.body;

  try {
    if (!email || !otp || !purpose) {
      return res
        .status(400)
        .json({ message: "Email, OTP and purpose are required." });
    }

    const userDoc = await User.findOne({ email });

    if (!userDoc) {
      return res.status(404).json({ message: "User not found." });
    }

    if (!userDoc.otpCodeHash || !userDoc.otpExpiresAt || !userDoc.otpPurpose) {
      return res.status(400).json({ message: "No active OTP request found." });
    }

    if (userDoc.otpPurpose !== purpose) {
      return res.status(400).json({ message: "This OTP is no longer valid." });
    }

    if (userDoc.otpExpiresAt.getTime() < Date.now()) {
      userDoc.otpCodeHash = null;
      userDoc.otpExpiresAt = null;
      userDoc.otpPurpose = null;
      await userDoc.save();

      return res.status(400).json({ message: "OTP has expired. Request a new one." });
    }

    if (hashOtp(otp) !== userDoc.otpCodeHash) {
      return res.status(400).json({ message: "Invalid OTP." });
    }

    if (purpose === "signup") {
      userDoc.isVerified = true;
    } else if (!userDoc.isVerified) {
      return res
        .status(400)
        .json({ message: "Verify your account before using login OTP." });
    }

    userDoc.otpCodeHash = null;
    userDoc.otpExpiresAt = null;
    userDoc.otpPurpose = null;
    await userDoc.save();

    issueAuthCookie(userDoc._id, res);

    const {
      password: _password,
      otpCodeHash: _otpCodeHash,
      ...userWithoutSensitiveFields
    } = userDoc.toObject();

    return res.status(200).json({
      user: userWithoutSensitiveFields,
      message: "OTP verified successfully.",
    });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.post("/api/resend-otp", async (req, res) => {
  const { email, purpose } = req.body;

  try {
    if (!email || !purpose) {
      return res.status(400).json({ message: "Email and purpose are required." });
    }

    const userDoc = await User.findOne({ email });

    if (!userDoc) {
      return res.status(404).json({ message: "User not found." });
    }

    const normalizedPurpose = !userDoc.isVerified ? "signup" : purpose;
    const otp = await createAndSendOtp(userDoc, normalizedPurpose);

    return res.status(200).json({
      message: "A new OTP has been sent to your email.",
      purpose: normalizedPurpose,
      ...getOtpDebugPayload(otp),
    });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
});

app.get("/api/fetch-user", async (req, res) => {
  const { token } = req.cookies;

  if (!token) {
    return res.status(401).json({ user: null, message: "No token provided." });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (!decoded) {
      return res.status(401).json({ user: null, message: "Invalid token" });
    }

    const userDoc = await User.findById(decoded.id).select(
      "-password -otpCodeHash"
    );

    if (!userDoc) {
      return res.status(404).json({ user: null, message: "No user found." });
    }

    res.status(200).json({ user: userDoc });
  } catch (error) {
    console.log("Error in fetching user: ", error.message);
    return res.status(401).json({ user: null, message: error.message });
  }
});

app.post("/api/logout", async (req, res) => {
  res.clearCookie("token");
  res.status(200).json({ message: "Logged out successfully" });
});

app.listen(PORT, () => {
  connectToDB();
  console.log(`Server is running on http://localhost:${PORT}`);
});

console.log("Gemini Key Loaded:", process.env.GOOGLE_GENAI_API_KEY?.slice(-6));