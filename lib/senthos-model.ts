import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const FEATURE_COUNT = 20;
export const MODEL_VERSION = "20260417T071458Z";
export const CUTOFF = 0.7;
export const featureNames = Array.from({ length: FEATURE_COUNT }, (_, index) => `Column_${index}`);

const specifications = {
  classifier: {
    name: "corr_class_classifier_lgbm.txt",
    digest: "8e09eaf16639792be1843417cd6cd34d1b0b9585ce5408b73f714840b510e051",
    objective: "binary sigmoid:1",
    count: 700,
  },
  regressor: {
    name: "corr_abs_regressor_lgbm.txt",
    digest: "5130d29b6ec7c927d76579ed710fd3016ea6a5a40727087f4ec8381405e49cc5",
    objective: "regression",
    count: 600,
  },
} as const;

type Specification = typeof specifications[keyof typeof specifications];
type Tree = { split: number[]; thresholds: number[]; left: number[]; right: number[]; values: number[] };
type Models = { classifier: Tree[]; regressor: Tree[] };
const cache = new Map<string, Promise<Models>>();

function fields(text: string) {
  const table = new Map<string, string>();
  for (const line of text.split("\n")) {
    const equals = line.indexOf("=");
    if (equals > 0) table.set(line.slice(0, equals), line.slice(equals + 1));
  }
  return table;
}

function readTree(text: string): Tree {
  const row = fields(text);
  const valuesFor = (name: string) => (row.get(name) ?? "").split(" ").filter(Boolean).map(Number);
  // The two approved exports contain numerical split type 2 and constant leaves.
  if (row.get("num_cat") !== "0" || row.get("is_linear") !== "0" ||
      valuesFor("decision_type").some((type) => type !== 2)) throw new Error("Unsupported Senthos tree format.");
  return {
    split: valuesFor("split_feature"),
    thresholds: valuesFor("threshold"),
    left: valuesFor("left_child"),
    right: valuesFor("right_child"),
    values: valuesFor("leaf_value"),
  };
}

async function load(directory: string, { name, digest, objective, count }: Specification) {
  const bytes = await readFile(resolve(directory, name));
  if (createHash("sha256").update(bytes).digest("hex") !== digest) {
    throw new Error("Model checksum does not match the tested Senthos artifact.");
  }
  const text = bytes.toString("utf8");
  const [header, ...parts] = text.split(/^Tree=\d+$/m);
  const metadata = fields(header);
  if (metadata.get("version") !== "v4" || metadata.get("objective") !== objective ||
      metadata.get("feature_names") !== featureNames.join(" ") || parts.length !== count) {
    throw new Error("Unsupported Senthos model header.");
  }
  return parts.map((part) => readTree(part.split("\nend of trees")[0]));
}

async function loadModels(directory: string): Promise<Models> {
  const [classifier, regressor] = await Promise.all([
    load(directory, specifications.classifier),
    load(directory, specifications.regressor),
  ]);
  return { classifier, regressor };
}

export function configuredDirectory() {
  const directory = process.env.SENTHOS_MODEL_DIR?.trim();
  if (directory) return resolve(directory);
  return process.env.NODE_ENV === "development" ? resolve("../output/senthos-model-test") : undefined;
}

export function modelsFor(directory: string) {
  const path = resolve(directory);
  const pending = cache.get(path);
  if (pending) return pending;
  const next = loadModels(path).catch((problem: unknown) => {
    cache.delete(path);
    throw problem;
  });
  cache.set(path, next);
  return next;
}

function sumTrees(trees: Tree[], features: readonly number[]) {
  let score = 0;
  for (const tree of trees) {
    let index = tree.split.length ? 0 : -1;
    while (index >= 0) {
      index = features[tree.split[index]] <= tree.thresholds[index] ? tree.left[index] : tree.right[index];
    }
    // LightGBM encodes leaf i as bitwise complement of i.
    score += tree.values[~index];
  }
  return score;
}

export function isFeatureVector(value: unknown): value is number[] {
  return Array.isArray(value) && value.length === FEATURE_COUNT &&
    value.every((item) => typeof item === "number" && Number.isFinite(item));
}

export function predict(models: Models, features: readonly number[]) {
  if (!isFeatureVector(features)) throw new Error("Supply exactly 20 finite numeric features.");
  const probability = 1 / (1 + Math.exp(-sumTrees(models.classifier, features)));
  return {
    probability,
    absoluteCorrelation: sumTrees(models.regressor, features),
    cutoff: CUTOFF,
    flagged: probability >= CUTOFF,
  };
}
