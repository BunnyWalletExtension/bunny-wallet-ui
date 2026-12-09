import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { test } from "node:test";
import { POST } from "../app/api/model-lab/route.ts";
import { isFeatureVector, modelsFor, predict } from "../lib/senthos-model.ts";

test("Model Lab rejects missing, nonnumeric and incorrectly sized vectors", async () => {
  assert.equal(isFeatureVector(Array(20).fill(1)), true);
  for (const features of [null, Array(19).fill(0), Array(20).fill("1"), Array(20).fill(Infinity)]) {
    assert.equal(isFeatureVector(features), false);
    const response = await POST(new Request("http://localhost/api/model-lab", {
      method: "POST",
      body: JSON.stringify({ features }),
    }));
    assert.equal(response.status, 400);
  }
});

test("verified Senthos models reproduce native predictions when the artifacts are installed", async (t) => {
  const directory = resolve(process.env.SENTHOS_MODEL_DIR || "../output/senthos-model-test");
  try {
    await access(resolve(directory, "corr_class_classifier_lgbm.txt"));
  } catch (problem) {
    if ((problem as NodeJS.ErrnoException).code !== "ENOENT" || process.env.SENTHOS_MODEL_DIR) throw problem;
    t.skip("External model artifacts are installed separately.");
    return;
  }
  const fixtures = JSON.parse(await readFile(new URL("../lib/senthos-fixtures.json", import.meta.url), "utf8")) as {
    features: number[];
    reference: { probability: number; absoluteCorrelation: number; flagged: boolean };
  }[];
  const models = await modelsFor(directory);
  assert.equal(models.classifier.length, 700);
  assert.equal(models.regressor.length, 600);
  for (const { features, reference } of fixtures) {
    const inference = predict(models, features);
    assert.ok(Math.abs(inference.probability - reference.probability) <= 1e-12);
    assert.ok(Math.abs(inference.absoluteCorrelation - reference.absoluteCorrelation) <= 1e-12);
    assert.equal(inference.flagged, reference.flagged);
  }
});
