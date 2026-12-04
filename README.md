# Consent Lens

A Chrome extension that helps you read privacy policies and terms of service. It points you to the passages worth reading closely and always shows the exact source text, never a verdict.

Everything runs locally in your browser. The policy, URL, and browsing history are never sent anywhere.

## What it shows

- **Passages worth reading closely**: AI training on your content, sale of personal data, third-party sharing, binding arbitration, class-action waivers, account termination, policy changes, data retention, and privacy rights.
- **Data map**: for each category (location, financial, contact info, contacts, your content, browsing & tracking, identifiers, usage & diagnostics, sensitive data), whether the document mentions selling, sharing, or collecting it, mentions an explicit limitation, or doesn't mention it at all.

Each item links back to the policy passage it came from.

## Install (should work on any chromium based browser)

1. Clone this repository.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the repository folder.
4. Open a privacy policy, click the Consent Lens icon, then **Map this page**.

The extension only requests `activeTab` and `scripting`. It reads a page only when you click the button, and only the page you're on.

## Limitations

- Matching is keyword- and pattern-based. It will miss things and flag things that don't apply, so open the passage before drawing conclusions.
- "Not mentioned" means the document doesn't say so. It does not mean the company doesn't do it.
- English only.
- It reports what the document says, not how the company behaves, and it is not legal advice.

## Development

No dependencies or build step. The analyzer (`analysis.js`) is a plain ES module, and the popup (`popup.js`) extracts the page text and renders the results.

```sh
npm test   # Node 18+
```

## License

[MIT](LICENSE)
