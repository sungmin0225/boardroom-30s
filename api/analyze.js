/* Optional serverless endpoint for Vercel style hosting.
   Uses a free tier key from environment variables when present.
   Without a key, or on any failure, returns the rule based result
   with engine set to "rule" so the UI badge stays honest.
   Never put a real key in this file. */
const engine = require("../engine.js");

function clamp(n, lo, hi) {
  n = Number(n);
  if (!isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, Math.round(n)));
}

function buildPrompt(text) {
  return [
    "당신은 까칠한 AI CFO와 현실파 팀장 두 명의 임원진입니다.",
    "아래 기획안을 예산, 리스크, 실행력 세 축으로 평가하세요.",
    "CFO는 숫자와 ROI를, 팀장은 일정과 인력을 집요하게 묻습니다.",
    "반드시 JSON만 출력하세요. 마크다운 금지.",
    '형식: {"probability":0-100,"verdict":"승인(80 이상)|조건부 승인(60~79)|반려(60 미만)","dims":{"budget":0-100,"risk":0-100,"execution":0-100},"debate":[{"who":"cfo","text":"..."},{"who":"lead","text":"..."},{"who":"cfo","text":"..."},{"who":"lead","text":"..."},{"who":"cfo","text":"..."}],"fixes":[{"label":"...","fix":"...","fixSentence":"..."},{"label":"...","fix":"...","fixSentence":"..."},{"label":"...","fix":"...","fixSentence":"..."}],"chips":[{"label":"...","sentence":"..."},{"label":"...","sentence":"..."},{"label":"...","sentence":"..."}],"found":["..."]}',
    "CFO는 입력의 금액을 직접 인용하고 월 금액이면 1년 총액으로 환산해 지적하세요. 팀장은 인원과 기간을 직접 인용하세요.",
    "UI 문구에 가운뎃점을 쓰지 마세요. 개인정보를 지어내지 마세요.",
    "기획안:",
    text
  ].join("\n");
}

async function callGroq(text) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || "llama-3.1-8b-instant",
      temperature: 0.7,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: buildPrompt(text) }]
    })
  });
  if (!r.ok) throw new Error("groq " + r.status);
  const data = await r.json();
  return JSON.parse(data.choices[0].message.content);
}

async function callGemini(text) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const model = process.env.GEMINI_MODEL || "gemini-2.0-flash";
  const r = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: buildPrompt(text) }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.7 }
      })
    }
  );
  if (!r.ok) throw new Error("gemini " + r.status);
  const data = await r.json();
  return JSON.parse(data.candidates[0].content.parts[0].text);
}

function sanitize(raw, fallback) {
  if (!raw || typeof raw !== "object") return null;
  const probability = clamp(raw.probability, 4, 96);
  const verdict = engine.verdictOf(probability);
  const meta = engine.verdictMeta(verdict);
  const dims = {
    budget: clamp(raw.dims && raw.dims.budget, 5, 97),
    risk: clamp(raw.dims && raw.dims.risk, 5, 97),
    execution: clamp(raw.dims && raw.dims.execution, 5, 97)
  };
  const debate = Array.isArray(raw.debate)
    ? raw.debate.filter((d) => d && (d.who === "cfo" || d.who === "lead") && d.text)
        .slice(0, 6)
        .map((d) => ({ who: d.who, text: String(d.text).replace(/[\u00b7\u2022\u318d]/g, ",").slice(0, 300) }))
    : [];
  const fixes = Array.isArray(raw.fixes)
    ? raw.fixes.filter((f) => f && f.fix).slice(0, 3).map((f) => ({
        label: String(f.label || "보완").slice(0, 30),
        fix: String(f.fix).slice(0, 120),
        fixSentence: String(f.fixSentence || f.fix).slice(0, 160)
      }))
    : [];
  if (debate.length < 2 || fixes.length < 3) return null;
  const chips = Array.isArray(raw.chips)
    ? raw.chips.filter((c) => c && c.label && c.sentence).slice(0, 3).map((c) => ({
        label: String(c.label).replace(/[\u00b7\u2022\u318d]/g, ",").slice(0, 20),
        sentence: String(c.sentence).replace(/[\u00b7\u2022\u318d]/g, ",").slice(0, 160)
      }))
    : [];
  return Object.assign({}, fallback, {
    probability, verdict, dims, debate, fixes,
    headline: meta.headline, stamp: meta.stamp,
    punchline: engine.pickPunchline(debate),
    chips: chips.length === 3 ? chips : fallback.chips,
    found: Array.isArray(raw.found) ? raw.found.map(String).slice(0, 9) : fallback.found,
    engine: "llm"
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  const rawText = String((body && body.text) || "").slice(0, 1200);
  const attempt = clamp((body && body.attempt) || 1, 1, 99);
  const masked = engine.maskSensitive(rawText);
  const fallback = Object.assign(engine.analyze(masked.text, attempt), { engine: "rule" });
  if (masked.text.trim().length < 10) {
    res.status(400).json({ error: "text too short" });
    return;
  }
  try {
    let llmRaw = null;
    try { llmRaw = await callGroq(masked.text); } catch (e) { llmRaw = null; }
    if (!llmRaw) { try { llmRaw = await callGemini(masked.text); } catch (e) { llmRaw = null; } }
    const result = sanitize(llmRaw, fallback) || fallback;
    res.status(200).json(result);
  } catch (e) {
    res.status(200).json(fallback);
  }
};
