export const STATUS_LABELS = Object.freeze({
  sold: "Mentions sale",
  shared: "Mentions sharing",
  collected: "Mentions collection",
  explicitly_not_collected: "Explicit limitation found",
  not_mentioned: "Not mentioned"
});

export const DATA_CATEGORIES = Object.freeze([
  {
    id: "location",
    label: "Location",
    terms: ["location", "geolocation", "gps", "precise location", "coarse location"]
  },
  {
    id: "financial",
    label: "Financial",
    terms: ["payment information", "credit card", "debit card", "bank account", "transaction history", "purchase history"]
  },
  {
    id: "contact",
    label: "Contact info",
    terms: ["contact information", "email address", "phone number", "mailing address", "postal address"]
  },
  {
    id: "contacts",
    label: "Contacts",
    terms: ["contact list", "address book", "contacts on your device"]
  },
  {
    id: "content",
    label: "Your content",
    terms: ["user content", "content you provide", "prompts", "prompt", "uploaded files", "uploads", "messages", "photos", "audio"]
  },
  {
    id: "tracking",
    label: "Browsing & tracking",
    terms: ["browsing history", "web activity", "cookies", "cookie", "web beacon", "pixels", "tracking"]
  },
  {
    id: "identifiers",
    label: "Identifiers",
    terms: ["device identifier", "advertising identifier", "unique identifier", "account identifier", "username", "account id"]
  },
  {
    id: "usage",
    label: "Usage & diagnostics",
    terms: ["usage data", "usage information", "analytics", "diagnostics", "diagnostic", "crash data", "interactions"]
  },
  {
    id: "sensitive",
    label: "Sensitive data",
    terms: ["sensitive personal information", "health data", "biometric", "genetic", "racial", "ethnic", "sexual orientation", "religious", "pregnancy"]
  }
]);

const STATUS_RANK = Object.freeze({
  not_mentioned: 0,
  explicitly_not_collected: 1,
  collected: 2,
  shared: 3,
  sold: 4
});

const ACTION_PATTERNS = Object.freeze([
  ["sold", /\b(?:sell|sold|sale)\b/i],
  ["shared", /\b(?:share|shared|disclose|disclosed|transfer|transferred|provide|provided)\b/i],
  ["collected", /\b(?:collect|collected|receive|received|obtain|obtained|process|processed|store|stored|retain|retained|track|tracked|use|used)\b/i]
]);

const CLAUSE_RULES = Object.freeze([
  {
    id: "model-training",
    label: "Your content may train or improve AI",
    kind: "watchout",
    priority: 1,
    summary: "Check whether this applies to your account and whether an opt-out exists.",
    match: findModelTraining
  },
  {
    id: "data-sale",
    label: "The policy mentions selling personal data",
    kind: "watchout",
    priority: 1,
    summary: "Read the definition of sale and any available opt-out before accepting.",
    expression: /\b(?:sell|sold|sale)\b[\s\S]{0,100}\b(?:personal|consumer|user|your|data|information)\b/i
  },
  {
    id: "third-party-sharing",
    label: "Data may be shared with third parties",
    kind: "watchout",
    priority: 2,
    summary: "Open the source passage to see which recipients and purposes are named.",
    expression: /\b(?:share|shared|disclose|disclosed|transfer|transferred|provide|provided)\b[\s\S]{0,120}\b(?:third[- ]part(?:y|ies)|vendor|service provider|affiliate)\b/i
  },
  {
    id: "binding-arbitration",
    label: "Binding arbitration appears in the policy",
    kind: "watchout",
    priority: 1,
    summary: "This can affect how disputes are resolved.",
    expression: /\b(?:binding arbitration|arbitrator|arbitral)\b/i
  },
  {
    id: "class-action-waiver",
    label: "A class-action waiver appears in the policy",
    kind: "watchout",
    priority: 1,
    summary: "This can limit participation in group legal claims.",
    expression: /\b(?:class action|class[- ]wide)\b/i
  },
  {
    id: "account-termination",
    label: "The service may suspend or terminate access",
    kind: "review",
    priority: 3,
    summary: "Check the stated reasons, notice, appeal, and data consequences.",
    expression: /\b(?:suspend|terminate|disable|close)\b[\s\S]{0,100}\b(?:account|access|service)\b/i
  },
  {
    id: "policy-changes",
    label: "The policy can be changed",
    kind: "review",
    priority: 3,
    summary: "Look for notice requirements and whether continued use counts as acceptance.",
    expression: /\b(?:update|modify|change|revise)\b[\s\S]{0,100}\b(?:terms|privacy policy|policy)\b/i
  },
  {
    id: "retention",
    label: "Data retention language appears",
    kind: "review",
    priority: 3,
    summary: "Check for a concrete duration, deletion process, and listed exceptions.",
    expression: /\b(?:retain|retention|store|storage)\b[\s\S]{0,100}\b(?:data|information|content|records)\b/i
  },
  {
    id: "data-rights",
    label: "Privacy controls or rights are described",
    kind: "right",
    priority: 4,
    summary: "Open the passage for eligibility, verification steps, exceptions, and request links.",
    match: findDataRights
  }
]);

export function analyzePolicy(input) {
  const blocks = normalizeBlocks(input);
  const dataMap = DATA_CATEGORIES.map((category) => analyzeCategory(blocks, category));
  const findings = CLAUSE_RULES
    .map((rule) => findClause(blocks, rule))
    .filter(Boolean)
    .sort((left, right) => left.priority - right.priority || left.label.localeCompare(right.label));

  return {
    title: input?.title ?? "Untitled policy",
    url: input?.url ?? "",
    blockCount: blocks.length,
    wordCount: blocks.reduce((total, block) => total + wordCount(block.text), 0),
    dataMap,
    findings
  };
}

function normalizeBlocks(input) {
  const source = Array.isArray(input?.blocks)
    ? input.blocks
    : typeof input?.text === "string"
      ? input.text.split(/\n{2,}/)
      : [];

  return source
    .map((entry) => {
      const rawText = typeof entry === "string" ? entry : entry?.text;
      const text = normalizeWhitespace(rawText);
      return {
        heading: typeof entry === "object" ? normalizeWhitespace(entry.heading) : "",
        text
      };
    })
    .filter((block) => wordCount(block.text) >= 4);
}

function analyzeCategory(blocks, category) {
  const termExpression = termExpressionFor(category.terms);
  let best = {
    category,
    status: "not_mentioned",
    evidence: null
  };

  for (const block of blocks) {
    const status = block.text
      .split(/(?<=[.!?;])\s+/)
      .filter((sentence) => termExpression.test(sentence))
      .map(classifyDataLanguage)
      .reduce((top, next) => (next && STATUS_RANK[next] > STATUS_RANK[top ?? "not_mentioned"] ? next : top), null);
    if (!status || STATUS_RANK[status] <= STATUS_RANK[best.status]) continue;

    best = {
      category,
      status,
      evidence: evidenceFor(block)
    };
  }

  return best;
}

function classifyDataLanguage(text) {
  let sawExplicitLimitation = false;

  for (const [status, expression] of ACTION_PATTERNS) {
    for (const match of allMatches(text, expression)) {
      if (!isNegatedAt(text, match.index)) return status;
      sawExplicitLimitation = true;
    }
  }

  return sawExplicitLimitation ? "explicitly_not_collected" : null;
}

function findClause(blocks, rule) {
  for (const block of blocks) {
    const matches = rule.match
      ? [rule.match(block.text)].filter(Boolean)
      : allMatches(block.text, rule.expression);
    if (!Array.from(matches).some((match) => !isNegatedAt(block.text, match.index))) continue;

    return {
      id: rule.id,
      label: rule.label,
      kind: rule.kind,
      priority: rule.priority,
      summary: rule.summary,
      evidence: evidenceFor(block)
    };
  }

  return null;
}

function findModelTraining(text) {
  const match = /\b(?:use|process)\b[\s\S]{0,100}\b(?:content|prompt|prompts|input|inputs|upload|uploads|message|messages)\b[\s\S]{0,100}\b(?:train|training|improve|improvement|develop|development)\b[\s\S]{0,100}\b(?:model|models|artificial intelligence|ai)\b/i.exec(text);
  return match;
}

function findDataRights(text) {
  const rights = text.match(/\b(?:access|delete|deletion|erase|erasure|correct|correction|portability|export|opt out|opt-out|object)\b/gi) ?? [];
  return rights.length >= 2 ? { index: text.search(/\b(?:access|delete|deletion|erase|erasure|correct|correction|portability|export|opt out|opt-out|object)\b/i) } : null;
}

function* allMatches(text, expression) {
  const global = new RegExp(expression.source, "gi");
  for (let match = global.exec(text); match; match = global.exec(text)) {
    yield match;
    global.lastIndex = match.index + 1;
  }
}

function evidenceFor(block) {
  return {
    heading: block.heading,
    quote: block.text
  };
}

function termExpressionFor(terms) {
  return new RegExp(`\\b(?:${terms.map(escapeRegExp).join("|")})\\b`, "i");
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isNegatedAt(text, index) {
  const before = text.slice(Math.max(0, index - 64), index);
  return /(?:\b(?:not(?! only)|never|no|neither|nor)\b|n't\b)[^.]{0,32}$/i.test(before);
}

function normalizeWhitespace(value) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function wordCount(text) {
  return text ? text.split(/\s+/).filter(Boolean).length : 0;
}
