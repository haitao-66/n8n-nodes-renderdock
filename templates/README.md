# n8n workflow template submission package

Three RenderDock workflow templates, prepared for submission to the n8n template library
(https://creators.n8n.io). Each JSON is self-contained: overview sticky note, section notes,
descriptive node names, placeholder-only values, no credentials or personal data.

## Templates

| File | Workflow name | Flow | RenderDock resource |
| --- | --- | --- | --- |
| `01-invoice-from-form.json` | Invoice PDF from form submission | Form Trigger → Invoice settings → Build invoice data (Code) → RenderDock → Save PDF to disk | `template` (Handlebars invoice) |
| `02-rss-digest-pdf.json` | Daily RSS digest as PDF | Schedule → Digest settings → RSS Read → Limit → Build digest Markdown (Code) → RenderDock → Save PDF to disk | `markdown` |
| `03-webpage-pdf-archive.json` | Scheduled web page PDF archive | Schedule → Archive settings → Split Out → RenderDock → Save PDF to disk | `url` (page → PDF) |

Screenshots (taken from a local n8n 2.48.5 instance) are in `screenshots/`.

## What the templates document

- Community node package: **`n8n-nodes-renderdock`**, tested with **0.1.5**. It is a verified
  community node, available on n8n Cloud and self-hosted instances.
- n8n: built and tested on **2.48.5** (self-hosted).
- RenderDock API key: free tier at https://renderdock.dev (200 renders/month). Create
  "RenderDock API" credentials in the RenderDock node.
- `Read/Write Files from Disk` writes to the folder set in "… settings". n8n restricts this node
  to `~/.n8n-files` by default (official Docker image: `/home/node/.n8n-files`). The default
  folder `/home/node/.n8n-files/renderdock-out` must exist before the first run — create it,
  or point `outputFolder` at another folder inside the allowed directory (or set
  `N8N_RESTRICT_FILE_ACCESS_TO`). On n8n Cloud, replace the final disk node with Google Drive,
  Gmail or Send Email (the PDF binary property is named `data`).

## How to submit

1. Sign in at https://creators.n8n.io (register a creator account if needed).
2. Submit **one template at a time** — start with `01-invoice-from-form.json`. The portal
   generates the title and description automatically from the workflow. Attach
   `screenshots/01-invoice-from-form.png` as the workflow image (required for community-node
   templates).
3. Wait for the review email. New creators can submit only one template until it is approved.
4. After approval, submit `02-rss-digest-pdf.json`, then `03-webpage-pdf-archive.json`.
5. After three approved templates you become a **verified creator**: badge on the site, batch
   submissions (up to 4), and eligibility to offer **paid templates** (payment, delivery and
   support are your responsibility).

Pre-submit checklist:

- [ ] Submit the exact JSON from this folder (rerun `node templates/build.mjs` if anything was edited)
- [ ] No secrets or personal identifiers in the JSON (`rd_` keys, emails, credential ids)
- [ ] Screenshot attached in the portal

## Test record — 2026-12-18

All three templates were imported into a local n8n 2.48.5 instance with `n8n-nodes-renderdock@0.1.5`
and executed end to end against RenderDock (`api.renderdock.dev` for `template`/`markdown`,
and a local API instance with the URL-render fix for `url`):

| Template | Test | Result |
| --- | --- | --- |
| 01 invoice | Real Form Trigger webhook (`/form/<webhookId>`, multipart `field-0` … `field-5`) | `invoice-TEST-FORM-0001.pdf`, 49 KB. Data verified: 2 × $450 = $900, tax 8% = $72, total $972 (PDF text contains 900/972) |
| 01 invoice | Code-node sample-data variant (same downstream chain) | `invoice-INV-2026-0142.pdf`, 50 KB |
| 02 digest | Manual run with an Atom feed (ruanyifeng.com), maxItems 5 | `daily-digest-2026-12-17.pdf`, 89 KB |
| 03 archive | Manual run, 2 URLs (renderdock.dev home + pricing) | `renderdock-home.pdf` 189 KB, `renderdock-pricing.pdf` 69 KB |

Notes:

- Form Trigger output keys are the `fieldName` values (n8n form trigger v2.4+); numeric fields
  arrive as numbers after parsing (`quantity: 2`, `unitPrice: 450`).
- The `url` resource test ran against a local RenderDock API that includes a renderer fix:
  `urlToPdf`/`urlToPng` now `await page.pdf()`/`page.screenshot()` before `page.close()`.
  Without that fix the API returned 500 / crashed the process on URL renders.
- `n8n execute` (CLI) only starts from a Manual Trigger; the tests used manual-trigger copies
  of the same JSON (trigger node swapped, everything else identical).

## Rebuild

```
node templates/build.mjs
```

writes the three JSON files from `build.mjs` + `invoice-template.hbs` (copy of
`renderdock/templates/invoice/template.hbs`). Node ids are deterministic, so rebuilds are
diff-stable.
