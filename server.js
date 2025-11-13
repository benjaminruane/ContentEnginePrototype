// server.js — Minimal backend for AI Content Engine (OpenAI-only)

import express from "express";
import cors from "cors";
import fetch from "node-fetch"; // Needed for Node 18/20 on Vercel

const app = express();
app.use(cors());
app.use(express.json({ limit: "5mb" }));

const PORT = process.env.PORT || 3000;
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";

const OUTPUT_TYPE_PROMPTS = {
  investor_commentary: `Audience: existing investors (LPs). Tone: concise, factual, professional. Avoid hype.
Include: period performance, drivers, material changes, portfolio actions, risk/mitigants, cautious outlook.`,
  detailed_investor_note: `Audience: existing investors and internal stakeholders. Tone: thorough, neutral, compliance-safe.
Include: context, factual analysis, key metrics, caveats, assumptions.`,
  press_release: `Audience: media & public. Tone: clear, objective, third-person. Avoid forward-looking promises.
Include: headline, dateline, who/what/when/where/why, quotes, boilerplate.`,
  linkedin_post: `Audience: professional network. Tone: crisp, accessible, compliance-aware.
Include: short hook, impact bullets, link, hashtags.`,
};

app.get("/health", (req, res) => res.json({ ok: true }));

function buildPrompt({ title, outputTypes, notes, publicSearch, sources }) {
  const filesText = (sources?.files || [])
    .map(f => `${f.name}:
${f.text.slice(0, 3000)}`).join("\n\n");
  const urlsText = (sources?.urls || [])
    .map(u => `${u.url}:
${u.text.slice(0, 3000)}`).join("\n\n");

  const sections = (outputTypes || []).map(t => {
    const guide = OUTPUT_TYPE_PROMPTS[t] || "(no guide)";
    return `### ${t}\nGuidelines:\n${guide}\nDraft (from sources):`;
  }).join("\n\n");

  return `Title: ${title || "Untitled"}\nPublic Domain Search: ${publicSearch ? "ON" : "OFF"}\n
User notes: ${notes || "(none)"}\n\nSources:\n${filesText}\n${urlsText}\n\n${sections}`;
}

async function callOpenAI({ modelId, temperature, maxTokens, prompt }) {
  if (!OPENAI_API_KEY) throw new Error("Missing OPENAI_API_KEY");
  const model = (String(modelId || "").replace(/^openai:/, "")) || "gpt-4o-mini";

  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${OPENAI_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: temperature ?? 0.3,
      max_tokens: maxTokens ?? 1200,
      messages: [
        { role: "system", content: "You are a factual, compliance-safe assistant that only writes from provided sources." },
        { role: "user", content: prompt }
      ]
    })
  });

  if (!resp.ok) throw new Error("OpenAI API error");
  const data = await resp.json();
  return data.choices?.[0]?.message?.content || "";
}

app.post("/generate", async (req, res) => {
  try {
    const { modelId, temperature, maxTokens, publicSearch, outputTypes, title, notes, sources } = req.body || {};
    const prompt = buildPrompt({ title, outputTypes, notes, publicSearch, sources });
    const output = await callOpenAI({ modelId, temperature, maxTokens, prompt });
    res.json({ output });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.post("/rewrite", async (req, res) => {
  try {
    const { modelId, temperature, maxTokens, publicSearch, outputTypes, title, rewriteNotes, sources } = req.body || {};
    const extra = rewriteNotes ? `\nUser revision notes:\n${rewriteNotes}\n` : "";
    const prompt = buildPrompt({ title, outputTypes, notes: extra, publicSearch, sources });
    const output = await callOpenAI({ modelId, temperature, maxTokens, prompt });
    res.json({ output });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.listen(PORT, () => console.log(`✅ Server running on ${PORT}`));
