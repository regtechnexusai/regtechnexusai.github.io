const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const loaderSource = fs.readFileSync(path.join(root, "alfiq/assets/regulatory-contract-loader.js"), "utf8");
const manifestPath = path.join(root, "regulatory-landscape/data/manifest.v1.json");
const sourcesPath = path.join(root, "regulatory-landscape/data/sources.v1.json");
const controlsPath = path.join(root, "regulatory-landscape/data/controls.v1.json");
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));

async function runLoader(overrides = {}) {
  const payloads = {
    "manifest.v1.json": overrides.manifest || read(manifestPath),
    "sources.v1.json": overrides.sources || read(sourcesPath),
    "controls.v1.json": overrides.controls || read(controlsPath)
  };
  const context = {
    window: {},
    fetch: async (url, options) => {
      assert.equal(url.startsWith("/regulatory-landscape/data/"), true, "AlfiQ may fetch only the same-origin public regulatory snapshot");
      assert.equal(options.method, "GET");
      assert.equal(options.credentials, "omit");
      assert.equal(options.cache, "no-cache");
      assert.deepEqual(Object.keys(options).sort(), ["cache", "credentials", "method"], "No request body, headers or assessment payload may be sent");
      const name = url.split("/").pop();
      assert.equal(url, "/regulatory-landscape/data/" + name);
      if (!payloads[name]) return { ok: false, status: 404 };
      return { ok: true, json: async () => payloads[name] };
    }
  };
  vm.runInNewContext(loaderSource, context, { filename: "regulatory-contract-loader.js" });
  return context.window.AlfiQRegulatoryContractLoader.load();
}

(async () => {
  const pack = await runLoader();
  assert.equal(pack.packVersion, "2027.01.02");
  assert.equal(pack.contractMeta.schemaVersion, "1.0.0");
  assert.ok(pack.rules.length > 0);
  assert.ok(pack.sourceReferences.every((x) => x.sourceId && x.sourceUrl));
  assert.ok(pack.sourceReferences.every((x) => x.status || x.sourceStatusLabel));
  const difcSource = pack.sourceReferences.find((x) => x.sourceId === "DIFC-SRC-DP-2026");
  assert.equal(difcSource.status, null);
  assert.equal(difcSource.sourceStatusLabel, "Commencement unconfirmed");
  assert.ok(difcSource.controlStatuses.includes("final_not_yet_effective"));
  assert.ok(pack.rules.every((x) => x.sourceId && x.provisionRef));
  assert.ok(pack.sourceReferences.some((x) => x.sourceId === "VARA-SRC-COMPANY-2025" && x.provision.includes("Part IV")));
  assert.ok(pack.rules.every((x) => (x.legalStatus === "in_force" || x.legalStatus === "final_not_yet_effective") && typeof x.statusLabel === "string"));
  assert.ok(pack.rules.some((x) => x.ruleId === "DIFC-DP-001" && x.legalStatus === "final_not_yet_effective"));
  assert.ok(pack.rules.some((x) => x.ruleId === "DIFC-DP-001" && x.sourceStatusLabel === "Commencement unconfirmed"));

  const withConsultation = read(controlsPath);
  withConsultation.controls.push({
    control_id: "TEST-CONSULTATION-EXCLUDED",
    jurisdiction: "ADGM",
    source_id: "ADGM-SRC-CP8-2026",
    provision_ref: "Consultation Paper No. 8 of 2026",
    status: "consultation",
    effective_date: null,
    requirement: "Synthetic test consultation item",
    keywords: ["synthetic consultation"],
    review_prompt: "This must not become an operative obligation prompt.",
    fact_classification: "verified_fact",
    human_review_required: true
  });
  const filtered = await runLoader({ controls: withConsultation });
  assert.ok(!filtered.rules.some((x) => x.ruleId === "TEST-CONSULTATION-EXCLUDED"));

  const mismatched = read(controlsPath);
  mismatched.dataset_version = "mismatch";
  await assert.rejects(() => runLoader({ controls: mismatched }), /dataset versions do not match/);

  const brokenFk = read(controlsPath);
  brokenFk.controls[0].source_id = "MISSING-SOURCE";
  await assert.rejects(() => runLoader({ controls: brokenFk }), /Unresolved, unconfirmed or cross-jurisdiction source reference/);

  console.log("AlfiQ regulatory contract tests passed.");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
