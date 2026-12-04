import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { analyzePolicy } from "../analysis.js";

const modelTrainingPassage = "We may use your prompts and uploaded files to train and improve our AI models.";

const samplePolicy = {
  title: "Example Privacy Policy",
  blocks: [
    {
      heading: "Information we share",
      text: "We may share personal data, including your precise location, with third-party service providers that operate our platform."
    },
    {
      heading: "Model improvement",
      text: modelTrainingPassage
    },
    {
      heading: "Billing",
      text: "We collect payment information and transaction history to process your purchases."
    },
    {
      heading: "Disputes",
      text: "Any dispute will be resolved by binding arbitration, and you waive the right to bring a class action."
    },
    {
      heading: "Changes",
      text: "We may update this privacy policy at any time, and your continued use accepts the changed policy."
    },
    {
      heading: "Retention and rights",
      text: "We retain personal data for up to 30 days. You may request access, correction, deletion, or portability through our privacy portal."
    }
  ]
};

function dataItem(analysis, id) {
  return analysis.dataMap.find((item) => item.category.id === id);
}

function finding(analysis, id) {
  return analysis.findings.find((item) => item.id === id);
}

test("maps explicit data language and high-priority clauses to source passages", () => {
  const analysis = analyzePolicy(samplePolicy);

  assert.equal(dataItem(analysis, "location").status, "shared");
  assert.equal(dataItem(analysis, "financial").status, "collected");
  assert.equal(dataItem(analysis, "content").status, "collected");

  assert.ok(finding(analysis, "model-training"));
  assert.ok(finding(analysis, "third-party-sharing"));
  assert.ok(finding(analysis, "binding-arbitration"));
  assert.ok(finding(analysis, "class-action-waiver"));
  assert.ok(finding(analysis, "policy-changes"));
  assert.ok(finding(analysis, "retention"));
  assert.ok(finding(analysis, "data-rights"));
  assert.equal(finding(analysis, "model-training").evidence.quote, modelTrainingPassage);
});

test("preserves explicit limitations instead of treating them as collection", () => {
  const analysis = analyzePolicy({
    title: "Limited collection policy",
    blocks: [
      {
        heading: "Location",
        text: "We do not collect precise location and we do not sell your personal information."
      },
      {
        heading: "Models",
        text: "We do not use your prompts to train AI models."
      }
    ]
  });

  assert.equal(dataItem(analysis, "location").status, "explicitly_not_collected");
  assert.equal(dataItem(analysis, "content").status, "explicitly_not_collected");
  assert.equal(finding(analysis, "data-sale"), undefined);
  assert.equal(finding(analysis, "model-training"), undefined);
});

test("reports not mentioned rather than claiming an absence of collection", () => {
  const analysis = analyzePolicy({
    title: "Short policy",
    blocks: [
      { heading: "Welcome", text: "This short policy explains how the service works for registered members." }
    ]
  });

  assert.equal(dataItem(analysis, "financial").status, "not_mentioned");
  assert.equal(dataItem(analysis, "financial").evidence, null);
});

test("keeps extension permissions limited to the active user-selected tab", () => {
  const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

  assert.deepEqual(manifest.permissions.sort(), ["activeTab", "scripting"]);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.action.default_popup, "popup.html");
});

test("recognizes common negation forms", () => {
  for (const text of [
    "Your precise location will not be shared with anyone.",
    "We won't share your precise location with anyone.",
    "We neither sell nor share your precise location with anyone."
  ]) {
    assert.equal(dataItem(analyzePolicy({ blocks: [text] }), "location").status, "explicitly_not_collected", text);
  }

  const notOnly = analyzePolicy({ blocks: ["We not only collect but also share your precise location."] });
  assert.equal(dataItem(notOnly, "location").status, "shared");
});

test("only classifies data language in the sentence that names the category", () => {
  const analysis = analyzePolicy({
    blocks: ["We use cookies to keep you signed in. Our office location is in Zurich."]
  });
  assert.equal(dataItem(analysis, "tracking").status, "collected");
  assert.equal(dataItem(analysis, "location").status, "not_mentioned");
});

test("checks every action mention, not only the first negated one", () => {
  const analysis = analyzePolicy({
    blocks: ["We do not sell your data to brokers. We sell personal data to advertising partners."]
  });

  assert.ok(finding(analysis, "data-sale"));
});
