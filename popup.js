import { analyzePolicy, STATUS_LABELS } from "./analysis.js";

const analyzeButton = document.querySelector("#analyze");
const analyzeAgainButton = document.querySelector("#analyze-again");
const readyState = document.querySelector("#ready-state");
const results = document.querySelector("#results");
const status = document.querySelector("#status");
const documentTitle = document.querySelector("#document-title");
const documentMeta = document.querySelector("#document-meta");
const findingsContainer = document.querySelector("#findings");
const dataMapContainer = document.querySelector("#data-map");

analyzeButton.addEventListener("click", analyzeActivePage);
analyzeAgainButton.addEventListener("click", analyzeActivePage);

if (!globalThis.chrome?.tabs || !globalThis.chrome?.scripting) {
  setStatus("Load this file as an unpacked Chrome extension to analyze the active page.", true);
  analyzeButton.disabled = true;
}

async function analyzeActivePage() {
  setBusy(true);
  setStatus("Reading the active page locally…");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No active tab is available.");

    const injection = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractPolicyDocument
    });
    const page = injection[0]?.result;

    if (!page?.blocks?.length) {
      throw new Error("No readable policy passages were found on this page.");
    }

    renderAnalysis(analyzePolicy(page));
    readyState.hidden = true;
    results.hidden = false;
    setStatus("");
  } catch (error) {
    readyState.hidden = false;
    setStatus(error.message || "Consent Lens could not read this page.", true);
  } finally {
    setBusy(false);
  }
}

function renderAnalysis(analysis) {
  documentTitle.textContent = analysis.title;
  documentMeta.textContent = `${analysis.blockCount} readable passages · ${analysis.wordCount.toLocaleString()} words · analyzed locally`;
  renderFindings(analysis.findings);
  renderDataMap(analysis.dataMap);
}

function renderFindings(findings) {
  findingsContainer.replaceChildren();

  if (!findings.length) {
    findingsContainer.append(
      createElement(
        "p",
        "empty-findings",
        "No high-priority clauses were automatically matched. That is not evidence that the policy is harmless or complete."
      )
    );
    return;
  }

  for (const finding of findings) {
    const details = createElement("details", `finding ${finding.kind}`);
    const summary = createElement("summary", "", finding.label);
    const body = createElement("div", "finding-body");
    body.append(createElement("p", "", finding.summary));
    appendEvidence(body, finding.evidence);
    details.append(summary, body);
    findingsContainer.append(details);
  }
}

function renderDataMap(dataMap) {
  dataMapContainer.replaceChildren();

  for (const item of dataMap) {
    const card = createElement("article", "data-card");
    card.append(createElement("h3", "", item.category.label));
    card.append(createElement("p", `state ${item.status}`, STATUS_LABELS[item.status]));

    if (item.evidence) {
      const details = createElement("details");
      details.append(createElement("summary", "", "Open source language"));
      appendEvidence(details, item.evidence);
      card.append(details);
    }

    dataMapContainer.append(card);
  }
}

function appendEvidence(container, evidence) {
  if (evidence.heading) {
    container.append(createElement("p", "quote-heading", evidence.heading));
  }
  container.append(createElement("blockquote", "quote", excerpt(evidence.quote)));
}

function excerpt(text, maximumLength = 760) {
  if (text.length <= maximumLength) return text;
  return `${text.slice(0, maximumLength).trimEnd()}…`;
}

function createElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function setBusy(isBusy) {
  analyzeButton.disabled = isBusy;
  analyzeAgainButton.disabled = isBusy;
  if (isBusy) analyzeButton.textContent = "Mapping this page…";
  else analyzeButton.textContent = "Map this page";
}

function setStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("error", isError);
}

function extractPolicyDocument() {
  const ignoredTags = new Set(["ASIDE", "FOOTER", "FORM", "HEADER", "NAV", "NOSCRIPT", "SCRIPT", "STYLE"]);
  const candidateSelectors = [
    "main",
    "article",
    "[role='main']",
    "#main-content",
    "#content",
    ".privacy-policy",
    ".policy",
    ".terms"
  ];
  const candidates = candidateSelectors
    .flatMap((selector) => Array.from(document.querySelectorAll(selector)))
    .filter((node, index, nodes) => nodes.indexOf(node) === index)
    .filter((node) => node.innerText?.trim().length > 300);
  const root = candidates.sort((left, right) => right.innerText.length - left.innerText.length)[0] ?? document.body;
  const nodes = Array.from(root.querySelectorAll("h1, h2, h3, h4, h5, h6, p, li, dd, td"));
  const blocks = [];
  const seen = new Set();
  let heading = "";

  for (const node of nodes) {
    if (ignoredTags.has(node.tagName) || node.closest("script, style, nav, footer, header, aside, form")) continue;

    const text = node.innerText.replace(/\s+/g, " ").trim();
    if (!text) continue;

    if (/^H[1-6]$/.test(node.tagName)) {
      heading = text;
      continue;
    }

    if (text.length < 28 || seen.has(text)) continue;
    seen.add(text);
    blocks.push({ heading, text });

    if (blocks.length >= 1_200) break;
  }

  if (!blocks.length) {
    const text = root.innerText.replace(/\s+/g, " ").trim();
    if (text) blocks.push({ heading: "", text: text.slice(0, 180_000) });
  }

  return {
    title: document.title,
    url: location.href,
    blocks
  };
}
