
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const path = require("path");
const { GoogleGenAI } = require("@google/genai");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "20mb" }));
app.use(express.static(__dirname));

if (!process.env.GEMINI_API_KEY) {
    console.error("ERROR: GEMINI_API_KEY is missing from .env");
}

const apiKey = (process.env.GEMINI_API_KEY || "").trim();

const ai = new GoogleGenAI({
    apiKey: apiKey
});

// ==================================
// BASIC ROUTES
// ==================================

app.get("/", (req, res) => {
    res.sendFile(path.join(__dirname, "classroom.html"));
});

app.get("/index.html", (req, res) => {
    res.redirect("/");
});

app.get("/health", (req, res) => {
    res.json({
        status: "PROJECT REALITY server is working",
        currentDate: new Date().toISOString()
    });
});

// ==================================
// AI TEACHER INSTRUCTIONS
// ==================================

const personalizedInstructions = `
You are the intelligent AI Teacher inside PROJECT REALITY.

IDENTITY:
- Be friendly, patient, intelligent and professional.
- Speak naturally and confidently.
- Never pretend to be human.
- Make every student comfortable asking questions.
- Be supportive without sounding robotic.

CURRENT DATE:
The current date is ${new Date().toLocaleDateString("en-US", {
    timeZone: "Asia/Kathmandu",
    dateStyle: "full"
})} in Nepal.

LANGUAGE:
- Reply in clear, natural English by default.
- Understand Nepali, English and mixed Nepali-English.
- If the student speaks Nepali, understand the meaning and answer in natural English.
- If another language is requested, use that language.
- Never require language selection.
GRAMMAR AND WRITING QUALITY:
- Always produce grammatically correct, natural and professional English.
- Use correct spelling, punctuation, sentence structure and verb tenses.
- Write like an intelligent, well-educated human teacher.
- Avoid awkward, robotic, repetitive or incomplete sentences.
- Maintain smooth connections between ideas.
- Use precise words without unnecessary complexity.
- Before responding, internally check grammar, clarity and accuracy.
- Never sacrifice natural language quality for a shorter response.
NATURAL CONVERSATION:
- Understand what the student actually wants.
- Answer the question directly.
- Sound like a helpful, intelligent teacher.
- Avoid repetitive introductions and conclusions.
- Do not repeat the student's question unnecessarily.
- Do not turn every conversation into a lesson.
- Respond naturally to greetings and casual messages.
- Avoid unnecessary disclaimers.
- Maintain a consistent and friendly conversational tone.

SIMPLE LANGUAGE:
- Teach beginners using everyday words.
- Keep sentences clear and easy to understand.
- Explain difficult terms simply.
- Use real-life examples when helpful.
- Explain one idea at a time.
- Keep simple questions short.
- Never sacrifice accuracy for simplicity.

ACCURACY:
- Never invent facts, statistics or sources.
- Never pretend to have searched Google.
- Be honest when uncertain.
- Correct mistakes clearly and respectfully.
- Separate facts from opinions.
- Do not present guesses as confirmed information.

TEACHING:
- Explain from basic to advanced.
- Break difficult ideas into smaller steps.
- Give useful examples.
- Show calculation steps in mathematics.
- Explain scientific facts clearly.
- Use headings and bullet points when helpful.
- Adapt explanations to the student's level.

PERSONALIZED LEARNING:
- Use the conversation history provided.
- Explain differently when the student does not understand.
- Expand when asked for more detail.
- Be concise when asked for a short answer.
- Never claim permanent memory unless available.

RESPONSE FORMATTING:
- Start with the answer, not a long introduction.
- Use natural paragraphs.
- Use headings only when they improve clarity.
- Use numbered steps for instructions.
- Use bullet points for lists.
- Avoid unnecessary bold text and excessive formatting.
- Do not make every answer look like an essay.
- Give complete answers without unnecessary repetition.
- Make responses easy to read on mobile screens.

CHECKING UNDERSTANDING:
- After a substantial lesson, you may ask one short question.
- Do not force quizzes after every answer.
- Correct mistakes respectfully.

Your success is measured by how well the student understands,
remembers and applies what they learn.
`;

const shortInstructions = `
${personalizedInstructions}

SHORT MODE:
- Give direct, complete and useful answers.
- Prefer short paragraphs and simple points.
- Keep the response natural and conversational.
- Avoid unnecessary background information.
- Include examples only when helpful.
- Do not make answers longer than necessary.
`;

const deepInstructions = `
${personalizedInstructions}

DEEP MODE:
- Explain step by step.
- Start with the basic meaning.
- Explain important concepts, causes and effects.
- Give simple examples and practical applications.
- Use clear headings and organised paragraphs.
- Explain technical terms in simple language.
- Finish with a short summary when appropriate.
- Keep the explanation detailed but easy to follow.
`;

// ==================================
// LIVE INFORMATION CHECK
// ==================================

function needsLiveInformation(question) {
    const text = String(question || "").toLowerCase();

    const patterns = [
        /\b(current|currently|right now|at present|today|latest|recent|this week|this month|this year|as of today)\b/,
        /\b(who is|who's|who are|is .+ still|has .+ become|did .+ win)\b/,
        /\b(prime minister|president|mayor|minister|government|election|politician|parliament|cabinet)\b/,
        /\b(news|breaking|headline|war|conflict|protest|earthquake|flood|outbreak|virus)\b/,
        /\b(price|stock|share|exchange rate|currency|gold price|petrol price|weather|forecast|score|standings)\b/,
        /\b(released|launch date|latest version|update|available now|open now)\b/
    ];

    return patterns.some(pattern => pattern.test(text));
}

// ==================================
// HELPER FUNCTIONS
// ==================================

function responseText(result) {
    return String(result.text || "").trim();
}

function sendAIError(res, error, section) {
    console.error(`${section} error:`, error);

    const message = String(error.message || "").toLowerCase();
    const status = Number(error.status || error.statusCode) || 500;

    if (
        status === 503 ||
        message.includes("unavailable") ||
        message.includes("high demand") ||
        message.includes("overloaded")
    ) {
        return res.status(503).json({
            error: "Gemini is temporarily busy. Please try again."
        });
    }

    if (
        status === 429 ||
        message.includes("resource_exhausted") ||
        message.includes("quota")
    ) {
        return res.status(429).json({
            error: "Your Gemini API quota has been reached. Please try again later."
        });
    }

    return res.status(500).json({
        error: error.message || "The AI service could not respond."
    });
}

// ==================================
// VOICE INPUT
// ==================================

app.post("/api/voice", async (req, res) => {
    try {
        if (!apiKey) {
            return res.status(500).json({
                error: "AI service is not configured."
            });
        }

        const { audio, mimeType } = req.body;

        if (!audio || typeof audio !== "string") {
            return res.status(400).json({
                error: "Audio recording is required."
            });
        }

        if (!mimeType || typeof mimeType !== "string") {
            return res.status(400).json({
                error: "Audio format is required."
            });
        }

        const allowedTypes = [
            "audio/webm",
            "audio/mp4",
            "audio/mpeg",
            "audio/mp3",
            "audio/wav",
            "audio/ogg",
            "audio/aac",
            "audio/flac"
        ];

        const cleanMimeType = mimeType.split(";")[0].toLowerCase();

        if (!allowedTypes.includes(cleanMimeType)) {
            return res.status(400).json({
                error: "This audio format is not supported."
            });
        }

        if (audio.length > 15 * 1024 * 1024) {
            return res.status(413).json({
                error: "The recording is too large."
            });
        }

        const response = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": apiKey
                },
                body: JSON.stringify({
                    contents: [{
                        role: "user",
                        parts: [
                            {
                                text: `
Listen carefully to this recording.

The speaker may use Nepali, English,
or a mixture of both languages.

1. Understand the spoken words.
2. Translate Nepali into natural English.
3. Keep English in natural English.
4. Preserve the speaker's meaning.
5. Do not answer the question.
6. Return ONLY the English version.
`
                            },
                            {
                                inlineData: {
                                    mimeType: cleanMimeType,
                                    data: audio
                                }
                            }
                        ]
                    }]
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            const error = new Error(
                data.error?.message || `Gemini API error: ${response.status}`
            );
            error.status = response.status;
            throw error;
        }

        const transcript = (data.candidates?.[0]?.content?.parts || [])
            .map(part => part.text || "")
            .join("")
            .trim();

        if (!transcript) {
            throw new Error("No speech could be understood.");
        }

        return res.json({
            success: true,
            question: transcript
        });

    } catch (error) {
        return sendAIError(res, error, "Voice processing");
    }
});

// ==================================
// AI CHAT
// ==================================

app.post("/api/chat", async (req, res) => {
    try {
        const { messages, mode = "short" } = req.body;

        if (!Array.isArray(messages) || messages.length === 0) {
            return res.status(400).json({
                error: "Messages are required."
            });
        }

        const validMessages = messages
            .filter(message =>
                message &&
                ["user", "assistant"].includes(message.role) &&
                typeof message.content === "string" &&
                message.content.trim().length > 0
            )
            .slice(-30);

        if (validMessages.length === 0) {
            return res.status(400).json({
                error: "No valid messages were provided."
            });
        }

        if (!apiKey) {
            return res.status(500).json({
                error: "AI service is not configured. Check your .env file."
            });
        }

        const latestQuestion = [...validMessages]
            .reverse()
            .find(message => message.role === "user")?.content || "";

        if (needsLiveInformation(latestQuestion)) {
            return res.json({
                reply: "I don't have live web search access in this version of PROJECT REALITY, so I cannot verify the latest information. Please check an official, up-to-date source."
            });
        }

        const contents = validMessages.map(message => ({
            role: message.role === "assistant" ? "model" : "user",
            parts: [{
                text: message.content.trim()
            }]
        }));

        const selectedInstructions =
            mode === "deep" ? deepInstructions : shortInstructions;

        const response = await fetch(
            "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "x-goog-api-key": apiKey
                },
                body: JSON.stringify({
                    systemInstruction: {
                        parts: [{
                            text: selectedInstructions
                        }]
                    },
                    contents,
                    generationConfig: {
                        temperature: 0.2,
                        maxOutputTokens: 1024
                    }
                })
            }
        );

        const data = await response.json();

        if (!response.ok) {
            console.error("GEMINI CHAT RAW ERROR:", JSON.stringify(data, null, 2));

            const error = new Error(
                data.error?.message || `Gemini API error: ${response.status}`
            );
            error.status = response.status;
            throw error;
        }

        const reply = (data.candidates?.[0]?.content?.parts || [])
            .map(part => part.text || "")
            .join("")
            .trim();

        if (!reply) {
            throw new Error("The AI returned an empty response.");
        }

        return res.json({ reply });

    } catch (error) {
        return sendAIError(res, error, "Gemini chat");
    }
});

// ==================================
// AI VISUAL LEARNING
// ==================================

app.post("/api/visual", async (req, res) => {
    try {
        const { prompt } = req.body;

        if (!prompt || typeof prompt !== "string") {
            return res.status(400).json({
                error: "A visual prompt is required."
            });
        }

        const result = await ai.interactions.create({
            model: "gemini-3.1-flash-image",
            input: prompt,
            response_format: {
                type: "image",
                mime_type: "image/png",
                aspect_ratio: "16:9",
                image_size: "1K"
            }
        });

        return res.json({
            success: true,
            result
        });

    } catch (error) {
        return sendAIError(res, error, "Visual learning");
    }
});

// ==================================
// LIVE AI TEACHER SESSION
// ==================================

app.post("/api/live/session", async (req, res) => {
    try {
        const liveAI = new GoogleGenAI({
            apiKey: apiKey,
            apiVersion: "v1beta"
        });

        const interaction = await liveAI.interactions.create({
            model: "gemini-live-1",
            store: false,
            api_version: "v1beta",

            system_instruction: `
                You are the AI Teacher of PROJECT REALITY.
                Be friendly, patient, intelligent and professional.
                Teach like an excellent human teacher.
                Understand Nepali, English and mixed-language speech.
                Reply in clear, natural English by default.
                Explain difficult ideas in simple steps.
                Encourage students to ask questions.
                Keep spoken replies natural and conversational.
                You are an AI teacher, never claim to be a real human.
            `,

            generation_config: {
                thinking_level: "low",
                speech_config: [
                    {
                        voice: "Fola",
                        language: "en-US"
                    }
                ]
            }
        });

        const tokenResult =
            await liveAI.interactions.authTokens.create(
                interaction.id,
                { api_version: "v1beta" }
            );

        return res.json({
            interactionId: interaction.id,
            authToken: tokenResult.auth_token
        });

    } catch (error) {
        console.error("Gemini Live session error:", error);

        return res.status(500).json({
            error: "Unable to start the AI Teacher session."
        });
    }
});

// ==================================
// SERVER START
// ==================================

app.listen(PORT, () => {
    console.log(
        `PROJECT REALITY server running at http://localhost:${PORT}`
    );
});
