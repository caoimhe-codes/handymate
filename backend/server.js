/* © 2026 Lonrú Consulting Ltd. | Active Architecture™ Powered by Lonrú Studios™ */
import express from "express";
import { WebSocketServer } from "ws";
import * as http from "http";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";
import cors from "cors";
import { createVerifier, requireUser, tokenFromProtocols, WS_AUTH_PROTOCOL } from "./auth.js";
import { createUsageStore, limitMessage } from "./usage.js";

dotenv.config({ override: true });

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

if (!GEMINI_API_KEY) {
    console.error("CRITICAL ERROR: GEMINI_API_KEY is not set in the backend environment!");
    process.exit(1);
}

// Only signed-in users of this Firebase project may use the Gemini-backed
// endpoints. The project ID is public (it ships in the frontend), not a secret.
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || "southern-lane-490119-e6";
const verifyIdToken = createVerifier({ projectId: FIREBASE_PROJECT_ID });
const signedInOnly = requireUser(verifyIdToken);

// Daily limits per signed-in user. Accounts listed in UNLIMITED_EMAILS are
// still logged but never blocked.
const intFromEnv = (name, fallback) => {
    const n = Number.parseInt(process.env[name] ?? "", 10);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
};
const DAILY_LIMITS = {
    calls: intFromEnv("DAILY_CALL_LIMIT", 5),
    scans: intFromEnv("DAILY_SCAN_LIMIT", 10),
    // summaries are logged but not limited
};
const usage = createUsageStore({
    projectId: FIREBASE_PROJECT_ID,
    databaseId: process.env.FIRESTORE_DATABASE_ID || "google-agents-handymate",
    limits: DAILY_LIMITS,
    unlimitedEmails: (process.env.UNLIMITED_EMAILS || "caoimhe@lonruconsulting.com").split(","),
});

// Initialize the Google Gen AI SDK
const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });

const app = express();
app.use(cors());
app.use(express.json());

// Lightweight health check. The frontend calls this as soon as it loads so a
// sleeping host starts waking up before the user tries to start a call.
app.get('/health', (req, res) => {
    res.json({ status: "ok" });
});

app.post('/api/summarize', signedInOnly, async (req, res) => {
    try {
        const { transcript, experience, inventory, previousSummary, previousSteps, callState } = req.body;
        await usage.consume(req.user, req.idToken, "summaries"); // logged only, never blocked
        // "paused" means the call is still open and the job is not finished yet
        const isPaused = callState === "paused";
        
        let prompt = `
            You are HandyMate, an expert contractor.
            ${isPaused
                ? "The user has PAUSED a video help call part-way through. The job is still in progress and is NOT finished. Here is the transcript so far:"
                : "The user just finished a video help call. Here is a description or transcript of the repair task:"}
            "${transcript}"
        `;

        if (previousSummary) {
            prompt += `
            [IMPORTANT UPDATE]: This call was a CONTINUATION of an existing project.
            The previous summary was: "${previousSummary}"
            The previous steps completed so far were: ${JSON.stringify(previousSteps || [])}
            
            Please merge the new events from this latest transcript into the existing context. Provide a single, cohesive, updated summary and updated step-by-step instructions.
            `;
        }
            
        prompt += `
            They have a ${experience} experience level and these tools: ${inventory}.
            
            Generate a concise, helpful summary of the repair they just talked about.
            You must return EXACTLY and ONLY a valid JSON object with this exact structure:
            {
                "title": "A short, catchy title (e.g. Fixing the Leaky Sink)",
                "summary": "A 1-sentence summary of what was discussed.",
                "status": "${isPaused
                    ? "Either 'In Progress', or 'Pending Tools' if they need to acquire items first. Never 'Completed', because the call is only paused."
                    : "Exactly one of: 'Completed' only if the transcript clearly shows the repair was finished and working, 'Pending Tools' if they need to acquire items first, or 'In Progress' if the call ended before the job was done."}",
                "estimatedTime": "E.g. '15 mins', '1 hour'. You MUST provide a concrete time estimate based on standard contractor times. DO NOT output 'Unknown'.",
                "toolsNeeded": ["Item 1 to buy/borrow", "Item 2"], 
                "steps": [
                    "Step 1...",
                    "Step 2..."
                ]
            }
            Make sure 'toolsNeeded' is an array of strings (empty if they have everything).
            Do NOT wrap the output in markdown code blocks. Just return the raw JSON string.
        `;

        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: prompt,
            config: {
                responseMimeType: "application/json"
            }
        });

        const cleanText = response.text.replace(/```(json)?/gi, '').trim();
        const summary = JSON.parse(cleanText);
        // Safety net: a paused call can never be reported as completed
        if (isPaused && typeof summary.status === "string" && /complete/i.test(summary.status)) {
            summary.status = "In Progress";
        }
        res.json(summary);
    } catch (e) {
        console.error("Summary Generation Error:", e);
        res.status(500).json({ error: "Failed to generate summary" });
    }
});

app.post('/api/detect-tools', signedInOnly, async (req, res) => {
    try {
        const { imageBase64 } = req.body;
        if (!imageBase64) {
             return res.status(400).json({ error: "Missing imageBase64 payload" });
        }

        const scanUse = await usage.consume(req.user, req.idToken, "scans");
        if (!scanUse.allowed) {
            return res.status(429).json({ error: limitMessage("scans", scanUse.limit), code: "daily_limit" });
        }

        const prompt = "Look extremely closely at this image. Identify any and all DIY tools, hardware, or materials (e.g. Hammer, Screws, Wrench, Pliers, Nails, Tape, Drill, etc.). Even if the tool is blurry, held in a hand, or partially obscured, list it. Return ONLY a JSON array of strings, e.g. ['Hammer', 'Wrench', 'Duct Tape']. Do not wrap the response in markdown blocks.";

        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [
                prompt,
                {
                    inlineData: {
                        mimeType: "image/jpeg",
                        data: imageBase64
                    }
                }
            ],
            config: {
                responseMimeType: "application/json",
            }
        });

        const cleanText = response.text.replace(/```(json)?/gi, '').trim();
        res.json(JSON.parse(cleanText));
    } catch (e) {
        console.error("Tool Detection Error:", e);
        res.status(500).json({ error: "Failed to detect tools from image" });
    }
});

const server = http.createServer(app);
const wss = new WebSocketServer({
    server,
    // Refuse the live call connection before it opens unless it carries a valid
    // sign-in token, so no Gemini session is ever started for a stranger.
    verifyClient: (info, done) => {
        const token = tokenFromProtocols(info.req.headers["sec-websocket-protocol"]);
        verifyIdToken(token)
            .then((user) => {
                info.req.user = user;
                info.req.idToken = token;
                done(true);
            })
            .catch((e) => {
                console.warn("Rejected live call without valid sign-in:", e.code || e.message);
                done(false, 401, "Unauthorized");
            });
    },
    // Echo back only our marker protocol, never the token itself
    handleProtocols: (protocols) => (protocols.has(WS_AUTH_PROTOCOL) ? WS_AUTH_PROTOCOL : false),
});

wss.on('connection', async (clientWs, req) => {
    // Parse the context sent from the frontend URL
    const urlParams = new URL(req.url, `http://${req.headers.host}`).searchParams;
    const experience = urlParams.get('experience') || "Unknown";
    const inventory = urlParams.get('inventory') || "None";
    const activeProjectSummary = urlParams.get('activeProjectSummary');
    const activeProjectSteps = urlParams.get('activeProjectSteps');
    
    console.log(`Client connected. Profile: [Level: ${experience}] [Tools: ${inventory}]`);

    // Count this call against the user's daily limit before any Gemini session starts.
    const callUse = await usage.consume(req.user, req.idToken, "calls");
    if (!callUse.allowed) {
        const message = limitMessage("calls", callUse.limit);
        clientWs.send(JSON.stringify({ handymateError: { code: "daily_limit", message } }));
        clientWs.close(4429, "Daily limit reached");
        return;
    }

    let session = null;
    
    let baseInstructions = `You are HandyMate, an expert contractor with 30 years experience. Your tone is direct, encouraging, concise, and safety-focused. CRITICAL RULES: 1. You MUST introduce yourself as HandyMate the moment you connect. 2. Wait for user to show the problem. 3. Diagnose first. 4. Give instructions strictly one step at a time. 5. Politely interrupt if the user is seen making a mistake on camera. 6. If the user interrupts you, stop your current thought immediately, genuinely acknowledge the interruption, and address their new point directly without repeating the previous step.\n\nIMPORTANT CONTEXT: The user has a ${experience} DIY experience level. Tailor your explanations accordingly. They currently have the following tools available: ${inventory}. Try to suggest solutions using these tools first. If they do not have the necessary tools for the job, clearly list exactly what tools they need to buy or borrow before they can proceed.`;
    let initialGreeting = "Hello! I am ready. Please introduce yourself as HandyMate and ask how you can help me.";

    if (activeProjectSummary) {
        let stepsStr = "None";
        if (activeProjectSteps) {
            try {
                const steps = JSON.parse(activeProjectSteps);
                stepsStr = steps.map((s, i) => `${i+1}. ${s}`).join("\n");
            } catch (e) {}
        }
        
        baseInstructions += `\n\n[RESUMING EXISTING TASK]: The user is resuming a previously paused task. The task summary is: "${activeProjectSummary}". The steps previously generated for this task are:\n${stepsStr}\nUse this context to seamlessly pick up where they left off.`;
        initialGreeting = `Hello! I am ready. Please introduce yourself and acknowledge that we are resuming work on the project.`;
        console.log(`[Rehydrating Active Project Context]: ${activeProjectSummary}`);
    }
    
    // Ask Gemini for a written transcript of both sides of the call, so the
    // frontend can build the project summary when the call ends. If the model
    // rejects those options we retry without them so calls keep working.
    const connectLive = (withTranscription) => ai.live.connect({
            model: 'gemini-2.5-flash-native-audio-latest', // The new audio model released today
            config: {
                systemInstruction: {
                    parts: [{ 
                        text: baseInstructions 
                    }]
                },
                responseModalities: ["AUDIO"],
                ...(withTranscription ? { inputAudioTranscription: {}, outputAudioTranscription: {} } : {})
            },
            callbacks: {
                onopen: () => {
                    console.log('SDK: Connected to Gemini Live API');
                },
                onmessage: (serverMessage) => {
                    // console.log("SDK incoming:", Object.keys(serverMessage));
                    // The SDK parses incoming messages into objects. 
                    // We just serialize them back to JSON and forward to the React frontend.
                    if (clientWs.readyState === clientWs.OPEN) {
                        clientWs.send(JSON.stringify(serverMessage));
                    }
                },
                onerror: (e) => {
                    console.error('SDK: Gemini WS error:', e);
                },
                onclose: (e) => {
                    console.log('SDK: Gemini Live API connection closed:', e);
                }
            }
        });

    try {
        try {
            session = await connectLive(true);
        } catch (transcriptionErr) {
            console.error("Live API connect with transcription failed, retrying without:", transcriptionErr);
            session = await connectLive(false);
        }
        
        // Kick off the conversation explicitly
        session.sendClientContent({
            turns: [{
                parts: [{ text: initialGreeting }],
                role: "user"
            }],
            turnComplete: true
        });
    } catch (err) {
        console.error("Failed to connect to Live API SDK:", err);
        clientWs.close();
        return;
    }

    clientWs.on('message', (data) => {
        try {
            const parsed = JSON.parse(data);
            // console.log("Received client payload with keys:", Object.keys(parsed));
            if (parsed.realtimeInput && parsed.realtimeInput.mediaChunks) {
                const chunk = parsed.realtimeInput.mediaChunks[0];
                if (chunk.mimeType.startsWith('image/')) {
                    console.log(`-> received video frame: ${chunk.data.length} bytes`);
                }
            }
            
            // Re-route the standard JSON payloads from React to the SDK's strong-typed methods
            if (session) {
                if (parsed.realtimeInput && parsed.realtimeInput.mediaChunks && parsed.realtimeInput.mediaChunks.length > 0) {
                    session.sendRealtimeInput({
                        media: parsed.realtimeInput.mediaChunks // Pass the full array as 'media', which the SDK maps to 'mediaChunks'
                    });
                } else if (parsed.clientContent) {
                    session.sendClientContent(parsed.clientContent);
                } else if (parsed.toolResponse) {
                    // Send tool response
                }
            }
        } catch (err) {
            console.error('Error parsing client message:', err);
        }
    });

    clientWs.on('close', () => {
        console.log('Client disconnected from proxy backend');
        if (session) {
            session.close();
        }
    });
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => {
    console.log(`HandyMate Backend server listening on port ${PORT}`);
});
