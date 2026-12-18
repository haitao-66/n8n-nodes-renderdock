# n8n workflow template submission package

Three RenderDock workflow templates, prepared for submission to the n8n template library
(https://creators.n8n.io). Each JSON is self-contained: overview sticky note, section notes,
descriptive node names, placeholder-only values, no credentials or personal data.

## Templates

| File | Workflow name | Flow | RenderDock resource |
| --- | --- | --- | --- |
| `01-invoice-from-form.json` | Invoice PDF from form submission | Form Trigger → Invoice settings → Build invoice data (Code) → Request valid? (IF) → RenderDock → Save PDF to disk → Email invoice to client → Show invoice sent. Invalid requests, render failures and email failures each end on their own Form Ending page | `template` (Handlebars invoice) + Send Email (SMTP) |
| `02-rss-digest-pdf.json` | Daily RSS digest as PDF | Schedule → Digest settings → RSS Read → Limit → Build digest Markdown (Code) → RenderDock → Save PDF to disk | `markdown` |
| `03-webpage-pdf-archive.json` | Scheduled web page PDF archive | Schedule → Archive settings → Split Out → RenderDock → Save PDF to disk | `url` (page → PDF) |

Screenshots (taken from a local n8n 2.48.5 instance) are in `screenshots/`.

Template 01 was rejected on 2026-12-18 as "too basic to meet our publishing criteria". Version 2
was rebuilt as a complete invoice flow: optional extra line items (`description | quantity | unit
price` per line), input validation with a form error page, PDF email delivery with the invoice
attached, and error pages for RenderDock and SMTP failures.

## What the templates document

- Community node package: **`n8n-nodes-renderdock`**, tested with **0.1.5**. It is a verified
  community node, available on n8n Cloud and self-hosted instances.
- n8n: built and tested on **2.48.5** (self-hosted).
- RenderDock API key: free tier at https://renderdock.dev (200 renders/month). Create
  "RenderDock API" credentials in the RenderDock node.
- Template 01 emails the invoice through `Send Email` and needs SMTP credentials; the PDF is
  attached from the binary property `data`. On n8n Cloud, replace `Send Email` and
  `Save PDF to disk` or attach your own mail provider as needed.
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

### Template 01 v2

Tested in a local n8n 2.48.5 instance with `n8n-nodes-renderdock@0.1.5`, RenderDock production API
(`api.renderdock.dev`) and a local SMTP sink. Submissions were made through the live Form Trigger
URL in a headless Chromium browser; completion pages, saved PDFs (pdfjs text extraction) and the
received email with its PDF attachment were checked for each scenario.

| Scenario | Input | Result |
| --- | --- | --- |
| Happy path | 2 × $450, tax 8% | `invoice-INV-2026-0142.pdf` (50,012 bytes): 2 × $450.00 = $900.00, tax $72.00, total $972.00; email to client@example.com with the PDF attached; page "Invoice INV-2026-0142 sent" |
| Extra line items | Main item 2 × $450 + `Web audit \| 1 \| 250` + `Extra landing page \| 2 \| 100` | 3-row invoice: subtotal $1,350.00, tax $108.00, total $1,458.00; PDF and email attached PDF verified |
| Invalid request | quantity 0 | Page "Invoice not created — … Quantity must be a positive number."; no PDF, no email |
| Render failure | RenderDock credential pointing at a stopped local API | Page "Could not render the invoice"; no PDF, no email |
| Email failure | SMTP credential pointing at a closed port | PDF saved (`invoice-INV-2026-0146.pdf`); page "Invoice saved, but the email was not sent" with the saved path |

All five executions finished with status `success`. The email body arrived with correct line
breaks, `From: Northwind Studio <billing@example.com>`, `To: client@example.com`, subject
`Invoice <number> from Northwind Studio`, and the attachment `invoice-<number>.pdf`.

### Templates 02 and 03

Imported into the same local n8n 2.48.5 instance with `n8n-nodes-renderdock@0.1.5` and executed end
to end against RenderDock (`api.renderdock.dev` for `markdown`, a local API instance with the
URL-render fix for `url`):

| Template | Test | Result |
| --- | --- | --- |
| 02 digest | Manual run with an Atom feed (ruanyifeng.com), maxItems 5 | `daily-digest-2026-12-17.pdf`, 89 KB |
| 03 archive | Manual run, 2 URLs (renderdock.dev home + pricing) | `renderdock-home.pdf` 189 KB, `renderdock-pricing.pdf` 69 KB |

Notes:

- Form Trigger output keys are the `fieldName` values (n8n form trigger v2.4+); numeric fields
  arrive as numbers after parsing (`quantity: 2`, `unitPrice: 450`).
- Form Ending pages (`n8n-nodes-base.form`, operation `completion`) respond to the form
  submission when the trigger has Form nodes connected; no `responseMode` override is needed.
- Template 01 was also tested against the previous v1 happy path (2 × $450, tax 8% → $972) as
  part of the v2 happy-path run above.
- The `url` resource test ran against a local RenderDock API that includes a renderer fix:
  `urlToPdf`/`urlToPng` now `await page.pdf()`/`page.screenshot()` before `page.close()`.
  Without that fix the API returned 500 / crashed the process on URL renders.
- `n8n execute` (CLI) only starts from a Manual Trigger; the 02/03 tests used manual-trigger
  copies of the same JSON (trigger node swapped, everything else identical).

## Rebuild

```
node templates/build.mjs
```

writes the three JSON files from `build.mjs` + `invoice-template.hbs` (copy of
`renderdock/templates/invoice/template.hbs`). Node ids are deterministic, so rebuilds are
diff-stable.
