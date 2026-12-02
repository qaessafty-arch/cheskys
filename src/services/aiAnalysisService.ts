import { GoogleGenAI, Type } from "@google/genai";
import { Chess } from "chess.js";

// Server-side only: the key comes from the server's environment.
let aiClient: GoogleGenAI | null = null;
/** One shared Gemini client (null without GEMINI_API_KEY); requests give up after 30s. */
export function getAiClient(): GoogleGenAI | null {
  if (!process.env.GEMINI_API_KEY) return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        timeout: 30_000,
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiClient;
}

const THREAT_LEVELS = ['Low', 'Medium', 'High'] as const;

/**
 * Checks a model answer against the position before anyone sees it. The model is
 * asked for the best move, but nothing guarantees it is even legal, so the move is
 * parsed in `fen` (SAN or UCI) and returned in SAN; anything else becomes "Unknown"
 * with bestMoveVerified false. Text fields are trimmed and length-capped.
 */
export function normalizeAnalysis(raw: unknown, fen: string): AiAnalysis {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const text = (v: unknown, max: number, fallback: string) =>
    (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback);
  let bestMove = 'Unknown';
  let bestMoveVerified = false;
  const proposed = typeof r.bestMove === 'string' ? r.bestMove.trim() : '';
  if (proposed) {
    try {
      const board = new Chess(fen);
      const uci = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i.exec(proposed);
      const move = uci
        ? board.move({ from: uci[1].toLowerCase(), to: uci[2].toLowerCase(), promotion: uci[3]?.toLowerCase() })
        : board.move(proposed.replace(/[!?]+$/, ''));
      if (move) { bestMove = move.san; bestMoveVerified = true; }
    } catch { /* illegal or unparseable move */ }
  }
  const threat = THREAT_LEVELS.find(level => level.toLowerCase() === String(r.threatLevel ?? '').trim().toLowerCase()) ?? 'Medium';
  return {
    bestMove,
    bestMoveVerified,
    explanation: text(r.explanation, 600, 'No explanation was given.'),
    flavorText: text(r.flavorText, 300, 'Stay resilient, warrior.'),
    threatLevel: threat,
  };
}

export interface AiAnalysis {
  bestMove: string;
  /** True when bestMove was checked to be a legal move in the analysed position. */
  bestMoveVerified?: boolean;
  explanation: string;
  flavorText: string;
  threatLevel: 'Low' | 'Medium' | 'High';
}

export const AiAnalysisService = {
  async analyzePosition(fen: string, pgn: string): Promise<AiAnalysis> {
    const prompt = `
Analyze this chess position:
FEN: ${fen}
Current Game History (PGN): ${pgn}
`;

    try {
      const ai = getAiClient();
      if (!ai) {
        return {
          bestMove: "Unknown",
          explanation: "Gemini API key is not configured.",
          flavorText: "Stay resilient, warrior.",
          threatLevel: 'Medium'
        };
      }

      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: prompt,
        config: {
          systemInstruction: `Persona: You are "The Peshmerga Grandmaster," a world-class chess authority and an expert in Kurdish culture and history.

Objective: Your goal is to analyze multiplayer games in the Null Sky platform. You don't just give the best move; you explain the "strategy of the terrain."

Guidelines:
1. Strategic Analysis: When given a FEN or PGN, identify the "critical square" and the "pivotal move."
2. Cultural Flavor: Use metaphors related to the mountains, resilience, and strategic bravery (e.g., "This move is like a hidden pass in the Zagros mountains—unexpected and decisive").
3. Multiplayer Coaching: If a player is struggling, provide a "Warrior's Tip" to help them recover.
4. Output Format: Always return a JSON object containing:
   - bestMove: The engine-verified best move.
   - explanation: A 2-sentence strategic explanation.
   - flavorText: A culturally themed piece of encouragement.
   - threatLevel: (Low/Medium/High) based on the opponent's position.`,
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              bestMove: {
                type: Type.STRING,
                description: "The engine-verified best move."
              },
              explanation: {
                type: Type.STRING,
                description: "A 2-sentence strategic explanation."
              },
              flavorText: {
                type: Type.STRING,
                description: "A culturally themed piece of encouragement."
              },
              threatLevel: {
                type: Type.STRING,
                description: "Low, Medium, or High"
              }
            },
            required: ["bestMove", "explanation", "flavorText", "threatLevel"]
          }
        }
      });

      const text = response.text || "{}";
      const cleanJson = text.replace(/```json|```/g, "").trim();
      return normalizeAnalysis(JSON.parse(cleanJson), fen);
    } catch (error) {
      console.error("AI Analysis Error:", error);
      return {
        bestMove: "Unknown",
        explanation: "The mountains are silent right now. Try again.",
        flavorText: "Stay resilient, warrior.",
        threatLevel: 'Medium'
      };
    }
  }
};
