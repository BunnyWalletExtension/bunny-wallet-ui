import { objectives } from "../../../lib/composer.ts";
import { products } from "../../../lib/products.ts";
import { strategies } from "../../../lib/strategies.ts";

const bounded = (input: unknown, min: number, max: number): input is number =>
  typeof input === "number" && Number.isFinite(input) && input >= min && input <= max;

function configured() {
  return !!process.env.ANTHROPIC_API_KEY?.trim() && !!process.env.ANTHROPIC_MODEL?.trim();
}

export function GET() {
  return Response.json({ enabled: configured() }, { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  if (!configured()) return Response.json({ error: "AI explanations are disabled on this server." }, { status: 503 });
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return Response.json({ error: "Use the portfolio builder to request an explanation." }, { status: 403 });
  }
  const body = await request.text();
  if (body.length > 1800) return Response.json({ error: "Explanation input is too large." }, { status: 413 });

  let input: unknown;
  try { input = JSON.parse(body); } catch { return Response.json({ error: "Invalid explanation input." }, { status: 400 }); }
  if (!input || typeof input !== "object") return Response.json({ error: "Invalid explanation input." }, { status: 400 });
  const { objective, horizon, maxLoss, modeledLoss, cashWeight, lines } = input as Record<string, unknown>;
  if (!objectives.some((option) => option === objective) || !bounded(horizon, 1, 365) ||
      !bounded(maxLoss, 0, 100) || !bounded(modeledLoss, 0, 100) || !bounded(cashWeight, 0, 100) ||
      !Array.isArray(lines) || lines.length < 1 || lines.length > strategies.length) {
    return Response.json({ error: "Invalid portfolio profile." }, { status: 400 });
  }
  const allocations = [];
  for (const line of lines) {
    const strategy = strategies.find(({ id }) => id === line?.strategyId);
    const product = Object.entries(products).find(([id]) => id === line?.product)?.[1];
    if (!strategy || !product || !bounded(line?.weight, 0, 60)) {
      return Response.json({ error: "Invalid portfolio allocation." }, { status: 400 });
    }
    allocations.push({ strategy: strategy.name, product: product.title, weightPercent: line.weight });
  }

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY!.trim(),
        "anthropic-version": "2023-06-01",
      },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        model: process.env.ANTHROPIC_MODEL!.trim(),
        max_tokens: 180,
        system: "Explain this fictional paper portfolio in two short sentences. Use only the supplied percentages and objective. Mention the modeled downside and the role of cash when applicable. Avoid financial advice, forecasts, guarantees or instructions to trade. Do not change the allocation.",
        messages: [{ role: "user", content: JSON.stringify({
          objective, horizonDays: horizon, maxLossPercent: maxLoss, modeledLossPercent: modeledLoss, cashWeight, allocations,
        }) }],
      }),
    });
    if (!response.ok) throw new Error("Upstream explanation failed.");
    const data = await response.json() as { content?: { type: string; text?: string }[] };
    const explanation = data.content?.filter((item) => item.type === "text").map((item) => item.text).join(" ").trim().slice(0, 900);
    if (!explanation) throw new Error("Empty explanation.");
    return Response.json({ explanation });
  } catch {
    return Response.json({ error: "The AI explanation is temporarily unavailable. Your calculated plan is still valid." }, { status: 502 });
  }
}
