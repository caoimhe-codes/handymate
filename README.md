# HandyMate 🛠️
*The AI-Powered Contractor for DIY Success*

**Developed for the Google Gemini Live Agent Challenge 2026**
**© 2026 Lonrú Consulting Ltd. | Active Architecture™ Powered by Lonrú Studios™**

---

## Inspiration
DIY projects can be incredibly rewarding, but they often start (and end) with frustration. When you're mid-repair and realize you're doing something wrong, YouTube tutorials can only help so much—they can't look at your specific leaky pipe and tell you exactly what you've missed. Hardware store runs are frequent because of poor planning, and calling out a contractor for a 15-minute fix is prohibitively expensive. 

## What it does
**HandyMate** is a real-time, multimodal AI contractor that lives in your browser. Powered by the **Gemini 2.5 Flash Native Audio** model and **Google's Realtime Live API**, HandyMate doesn't just talk to you—it *sees* what you're doing.

You simply open the web app, set your phone up, and show HandyMate the problem. The agent instantly diagnoses the issue, asks clarifying questions in a natural, conversational tone, and guides you step-by-step through the repair.

### Key Features
1. **Real-Time Multimodal Vision & Audio:** HandyMate streams a live 1 FPS video feed of your camera straight to Gemini while holding a low-latency WebRTC audio conversation with you. If you pick up the wrong wire or use the wrong tool, HandyMate will literally interrupt you to keep you safe.
2. **Vision-Powered Tool Inventory:** Instead of typing out what tools you own, simply point your camera at your toolbox. HandyMate uses Gemini 1.5 Flash Vision to instantly scan and catalog your available equipment.
3. **Adaptive Context & Experience Leveling:** If you're a beginner, HandyMate explains things simply. If you're an expert, it skips the basics. If it suggests a fix but you don't have the right wrench in your inventory, it will advise you on exactly what you need to buy.
4. **Resumable Repair Calls:** Need to run to the hardware store? End the call. HandyMate automatically generates a structured step-by-step summary of the job and saves it to Firestore. When you return, click "Resume," and HandyMate will greet you with full knowledge of exactly where you left off.

---

## 🏗️ System Architecture

HandyMate uses a robust decouple architecture balancing the React frontend with a secure Express backend payload wrapper.

![HandyMate Architecture Schematic](./handymate_architecture.png)

```mermaid
sequenceDiagram
    participant User
    participant NextJS as Next.js Frontend (React)
    participant Node as Express Backend
    participant Gemini as Gemini Live API
    participant Firestore as Firebase DB

    User->>NextJS: Opens App & Scans Tools
    NextJS->>Node: POST /api/detect-tools (Base64 JPEG)
    Node->>Gemini: Gemini 1.5 Flash Vision Prompt
    Gemini-->>Node: JSON Array of Tools
    Node-->>NextJS: ['Hammer', 'Wrench']
    NextJS->>Firestore: Save Inventory

    User->>NextJS: Starts Live Call (Sends Audio/Video)
    NextJS->>Node: WebSocket Connect ?inventory=...&experience=...
    Node->>Gemini: Connect via @google/genai SDK (Injected System Prompt)
    
    loop Realtime Audio/Video Streaming
        NextJS->>Node: sendRealtimeInput (PCM Audio + JPEG Frame)
        Node->>Gemini: Forward mediaChunk
        Gemini-->>Node: Model Turn (PCM Audio Output)
        Node-->>NextJS: WebSocket Play Audio Buffer
    end

    User->>NextJS: Ends Call & Saves Project
    NextJS->>Node: POST /api/summarize (Transcript)
    Node->>Gemini: Summarization Prompt
    Gemini-->>Node: Structured JSON Object (Title, Summary, Steps)
    Node-->>NextJS: Project JSON
    NextJS->>Firestore: Write Project to NextJS State
```

---

## 🚀 How we built it
- **Frontend:** Next.js 14 (App Router), React Hooks, Tailwind CSS (Teal Glassmorphism theme), HTML5 `<canvas>` API for frame extraction, Web Audio API for PCM encoding.
- **Backend:** Node.js, Express, `ws` (WebSockets).
- **AI Models:** `@google/genai` (Official SDK), `gemini-2.5-flash-native-audio-latest` for realtime streaming, `gemini-1.5-flash` for static vision parsing.
- **Database:** Firebase Authentication & Firestore (NoSQL).

### Challenges we ran into
The most significant hurdle was mapping the browser's local MediaStream into Google's strict `{ realtimeInput: { mediaChunks } }` format via an intermediary Node.js server. We initially achieved duplex audio, but the AI couldn't "see" the problem. We solved this by architecting a hidden Javascript loop in our custom `useLiveAPI` hook that draws the `<video>` stream onto a hidden `<canvas>`, compresses it to a JPEG, and fires a Base64 frame across the WebSocket every 1000ms alongside the audio buffer. 

## Accomplishments that we're proud of
We are incredibly proud of achieving true *multimodality* in a web browser without natively compiled apps. The fact that HandyMate can interrupt its own synthesized speech the millisecond you point your camera at a new tool or ask a clarifying question feels like magic. We are also proud of the dynamic Context Injection—saving a user's tool inventory to Firestore and seamlessly feeding it back into the Gemini Live API prompt during a completely separate session created a profoundly "stateful" feeling that regular LLMs lack.

## What we learned
We learned the intricacies of the WebAudio API and WebSocket buffering, particularly handling the subtle differences in how iOS Safari and Chrome manage AudioContext lifecycles. We also learned how incredibly fast the new Gemini 2.5 Flash Native Audio model truly is when properly fed PCM data instead of standard JSON REST payloads.

## What's next for HandyMate: The Just-In-Time AI-Powered DIY Contractor
- Native iOS and Android application wrapper.
- Integration with local hardware store inventory APIs (e.g. Home Depot) to automatically build shopping carts when users lack the tools required for a diagnosis.
- AR overlays projecting arrows directly onto the user's video feed.
- **Cross-device Google Authentication** utilizing Firebase Auth to allow users to securely log in and sync their DIY inventory and past project history across laptops, tablets, and mobile devices.

---

## 💻 Reproducible Testing Instructions
To run this project locally for judging or development:

1. **Clone the repository:**
   `git clone https://github.com/caoimhe-codes/handymate.git`
   `cd handymate`

2. **Start the Express WebSocket Backend:**
   Create a `.env` file in the `/backend` directory containing `GEMINI_API_KEY=your_key_here`.
   `cd backend`
   `npm install`
   `node server.js`
   *(Runs on port 8080)*

3. **Start the Next.js Frontend:**
   Create a `.env.local` file in `/frontend` containing your Firebase config keys.
   `cd frontend`
   `npm install`
   `npm run dev`
   *(Runs on port 3000)*

## ☁️ Proof of Deployment (Google Cloud)
HandyMate fulfills the competition requirement of utilizing Google Cloud Architecture. 
The entire production Next.js frontend routes its WebSocket `<canvas>` frame extraction and WebAudio PCM buffers directly through the Node.js payload wrapper, which is containerized via Docker and actively deployed via **Google Cloud Run** (`https://handymate...run.app`). The database state is managed securely via **Google Firebase/Firestore**.

## 🧭 Current deployment and operations (updated 30 December 2026)

This section describes how HandyMate is hosted and run today. The sections above are the original project write-up and are kept as written.

### Where it runs
- **Site:** https://handymate.vercel.app/ (Vercel, deploys automatically from `main`).
- **Backend:** https://handymate-backend-96j5.onrender.com (Render, Docker, deploys automatically from `main`). It is on a free instance, so it sleeps when idle. The site wakes it by calling `/health` as soon as a page opens, and the Call button shows a waking-up state until it answers.
- **Accounts and data:** Firebase Authentication (Google sign-in) and Firestore, in the Google Cloud project `google-agents` (ID `southern-lane-490119-e6`), database `google-agents-handymate`.

### Access and limits
- Every Gemini-backed backend route requires a signed-in user. The backend verifies the Firebase ID token (see `backend/auth.js`).
- Daily limits per account are set on the backend host: `DAILY_CALL_LIMIT` (currently 3) and `DAILY_SCAN_LIMIT` (default 10). Accounts in `UNLIMITED_EMAILS` are logged but never blocked.
- Usage is counted per account per day in the Firestore `usage` collection (see `backend/usage.js`). The owner can view it at `/admin`.
- Firestore security rules live in `firestore.rules`. They are published by hand in the Firebase console (Firestore > Rules), so keep the file and the console in step.

### Settings
| Where | Name | Purpose |
| :--- | :--- | :--- |
| Render | `GEMINI_API_KEY` | Gemini API key (secret) |
| Render | `DAILY_CALL_LIMIT`, `DAILY_SCAN_LIMIT` | Daily limits per account (optional) |
| Render | `UNLIMITED_EMAILS` | Comma-separated uncapped accounts (optional) |
| Render | `FIREBASE_PROJECT_ID`, `FIRESTORE_DATABASE_ID` | Override the defaults in `backend/server.js` (optional) |
| Vercel | `NEXT_PUBLIC_WS_URL`, `NEXT_PUBLIC_API_URL` | Backend addresses |
| Vercel | `NEXT_PUBLIC_FIREBASE_*` | Firebase web config |
| Vercel | `NEXT_PUBLIC_OWNER_EMAIL` | Owner account for `/admin` (optional) |

### Working on it
- Backend tests: `cd backend && npm test`.
- Changes go through pull requests. Merging to `main` deploys both the site and the backend.
- Google sign-in does not work on Vercel preview addresses unless the address is added to Firebase authorised domains, so sign-in flows are tested on the live site.
- On an iPhone, add the site to the home screen from the browser with Open as Web App turned off, so it opens in the default browser.

---
Lonrú Consulting Ltd. © 2026 Lonrú Consulting Ltd. All Rights Reserved.
