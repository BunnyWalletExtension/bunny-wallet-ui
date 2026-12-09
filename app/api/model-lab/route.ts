import samples from "../../../lib/senthos-fixtures.json" with { type: "json" };
import { configuredDirectory, featureNames, isFeatureVector, modelsFor, MODEL_VERSION, predict } from "../../../lib/senthos-model.ts";

export const runtime = "nodejs";
const headers = { "cache-control": "no-store" };

export async function GET() {
  const directory = configuredDirectory();
  if (!directory) return Response.json({ available: false, reason: "Model artifacts are not configured." }, { headers });
  try {
    const models = await modelsFor(directory);
    return Response.json({
      available: true,
      version: MODEL_VERSION,
      features: featureNames,
      classifierTrees: models.classifier.length,
      regressorTrees: models.regressor.length,
      samples: samples.map(({ id, label, features }) => ({ id, label, features })),
    }, { headers });
  } catch {
    return Response.json({ available: false, reason: "The verified model files could not be loaded." }, { headers });
  }
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    const text = await request.text();
    if (text.length > 4096) return Response.json({ error: "Input is too large." }, { status: 413, headers });
    payload = JSON.parse(text);
  } catch {
    return Response.json({ error: "Input must be valid JSON." }, { status: 400, headers });
  }
  if (!payload || typeof payload !== "object" || !("features" in payload) || !isFeatureVector(payload.features)) {
    return Response.json({ error: "Supply exactly 20 finite numeric features." }, { status: 400, headers });
  }
  const directory = configuredDirectory();
  if (!directory) return Response.json({ error: "Model artifacts are not configured." }, { status: 503, headers });
  try {
    const models = await modelsFor(directory);
    return Response.json({ version: MODEL_VERSION, ...predict(models, payload.features) }, { headers });
  } catch {
    return Response.json({ error: "The verified model files could not be loaded." }, { status: 503, headers });
  }
}
