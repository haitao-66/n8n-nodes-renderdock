# n8n workflow template submission package

Three RenderDock workflow templates, prepared for submission to the n8n template library
(https://creators.n8n.io). Each JSON is self-contained: overview sticky note, section notes,
descriptive node names, placeholder-only values, no credentials or personal data.

## Templates

| File | Workflow name | Flow | RenderDock resource |
| --- | --- | --- | --- |
| `01-invoice-from-form.json` | Invoice PDF from form submission | Form Trigger → Invoice settings → Build invoice data (Code) → Request valid? (IF) → RenderDock → Save PDF to disk → Email invoice to client → Show invoice sent. Invalid requests, render failures and email failures each end on their own Form Ending page | `template` (Handlebars invoice) + Send Email (SMTP) |
| `02-rss-digest-pdf.json` | Daily RSS digest as PDF | Schedule → Digest settings → RSS Read → Limit → Build digest Markdown (Code) → Has stories? (IF) → RenderDock → Save PDF to disk → Email digest. Feed errors and RenderDock failures go to Send failure alert; an empty feed ends at Skip empty digest | `markdown` + Send Email (SMTP) |
| `03-webpage-pdf-archive.json` | Scheduled web page PDF archive | Schedule → Archive settings → Has pages to archive? (IF) → Split Out → RenderDock (dated filename) → Save PDF to disk → Email archived PDF. Render failures go to Summarize failed pages → Send failure alert; an empty page list ends at No pages - skip | `url` (page → PDF) + Send Email (SMTP) |

Screenshots (taken from a local n8n 2.48.5 instance) are in `screenshots/`.

Template 01 embeds a 4:28 walkthrough video: https://youtu.be/RUginIbuRw8 — also referenced by
the "Video walkthrough" sticky note (`@[youtube](RUginIbuRw8)`) in
`01-invoice-from-form.json`.

Template 01 was rejected on 2026-12-18 as "too basic to meet our publishing criteria". Version 2
was rebuilt as a complete invoice flow: optional extra line items (`description | quantity | unit
price` per line), input validation with a form error page, PDF email delivery with the invoice
attached, and error pages for RenderDock and SMTP failures. Templates 02 and 03 were rebuilt the
same day in the same style — empty-input/validation branches, an email delivery step and failure
alert emails — so they meet the same review bar. Per the reviewer's suggestion, template 01 v2 was
resubmitted on 2026-12-19 with the walkthrough video embedded as a sticky note on the canvas.

## What the templates document

- Community node package: **`n8n-nodes-renderdock`**, tested with **0.1.5**. It is a verified
  community node, available on n8n Cloud and self-hosted instances.
- n8n: built and tested on **2.48.5** (self-hosted).
- RenderDock API key: free tier at https://renderdock.dev (200 renders/month). Create
  "RenderDock API" credentials in the RenderDock node.
- Templates 01–03 send email through `Send Email` and need SMTP credentials; the PDF is attached
  from the binary property `data`. On n8n Cloud, replace `Send Email` and `Save PDF to disk` or
  attach your own mail provider as needed.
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

### Templates 02 and 03 v2

Executed in the same local n8n 2.48.5 instance with `n8n-nodes-renderdock@0.1.5` and the RenderDock
production API (`api.renderdock.dev`), with the local SMTP sink capturing email. Schedule triggers
were swapped for Manual Trigger copies (`n8n execute --id` CLI); everything else is identical to
the submitted JSON.

Template 02 — Daily RSS digest as PDF:

| Scenario | Input | Result |
| --- | --- | --- |
| Happy path | Ruanyifeng Atom feed (`https://www.ruanyifeng.com/blog/atom.xml`), maxItems 5 | `daily-digest-2026-12-18.pdf` (88,201 bytes): title, 3 linked stories with dates, Source line (pdfjs text verified); email `Daily Tech Digest - 2026-12-18` to reader@example.com with the PDF attached (88,201 bytes) |
| Empty feed | Local HTTP server serving an RSS feed with zero items | `Has stories?` false → `Skip empty digest`; no PDF, no email, execution success |
| Feed failure | Unreachable feed URL (`http://127.0.0.1:9/missing.xml`) | Feed error output → `Send failure alert` to admin@example.com with the connection error; no PDF, no digest email |
| Render failure | RenderDock credential pointing at a stopped local API | Render error output → `Send failure alert` to admin@example.com ("The service refused the connection"); no PDF, no digest email |
| Feed timeout (observed live) | HN feed was unreachable from the test machine | Feed error output → `Send failure alert` with the timeout message; no PDF |

Template 03 — Scheduled web page PDF archive:

| Scenario | Input | Result |
| --- | --- | --- |
| Happy path | Default page list (HN front page + RenderDock pricing) | `hacker-news-front-page-2026-12-18.pdf` (140,152 bytes) and `renderdock-pricing-2026-12-18.pdf` (50,163 bytes); two emails to records@example.com, subjects `Archived: <url>`, each with its dated PDF attached |
| Render failure (partial) | example.com + a private URL (`http://127.0.0.1:8899/internal`) | example.com archived and emailed; the private URL was rejected by RenderDock → one alert email to admin@example.com listing the URL and error; execution success |
| Multiple failures | Two private URLs | One alert email to admin@example.com listing both pages ("2 page(s) could not be archived") |
| Empty page list | `pages: []` | `Has pages to archive?` false → `No pages - skip`; no PDF, no email, execution success |

Notes:

- Form Trigger output keys are the `fieldName` values (n8n form trigger v2.4+); numeric fields
  arrive as numbers after parsing (`quantity: 2`, `unitPrice: 450`).
- Form Ending pages (`n8n-nodes-base.form`, operation `completion`) respond to the form
  submission when the trigger has Form nodes connected; no `responseMode` override is needed.
- Error branches (`onError: continueErrorOutput`) receive the paired input item plus an `error`
  string (`$json.error`); the failure alert emails include it. RenderDock handles items
  independently, so in the archive flow one failed page does not stop the other pages: good pages
  are still saved and emailed, failed ones are summarized in one alert email.
- An RSS feed with zero items returns no items, so `Read RSS feed` sets `alwaysOutputData: true`;
  `Build digest Markdown` then reports `hasStories: false` and the IF routes to `Skip empty digest`.
- `n8n execute` (CLI) only starts from a Manual Trigger; the 02/03 tests used manual-trigger
  copies of the same JSON (trigger node swapped, everything else identical).

## Rebuild

```
node templates/build.mjs
```

writes the three JSON files from `build.mjs` + `invoice-template.hbs` (copy of
`renderdock/templates/invoice/template.hbs`). Node ids are deterministic, so rebuilds are
diff-stable.
