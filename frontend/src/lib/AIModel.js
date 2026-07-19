const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export async function getAIRecommendation(prompt) {
  try {
    const response = await fetch(`${API_URL}/ai-recommendations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      credentials: "include",
      body: JSON.stringify({ prompt }),
    });

    const payload = await response.json();

    if (!response.ok) {
      return {
        data: null,
        error: payload?.message || "Failed to get recommendations.",
      };
    }

    return {
      data: payload?.data || null,
      error: null,
    };
  } catch (error) {
    console.error("Error fetching AI recommendations:", error);

    return {
      data: null,
      error: "Backend is unreachable. Make sure the server is running.",
    };
  }
}
