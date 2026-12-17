// Builds the three n8n workflow template JSON files for the RenderDock community node.
// Usage: node templates/build.mjs   (from the n8n-nodes-renderdock repo root or this folder)
//
// The generated JSONs are the exact files to submit to creators.n8n.io.
// They intentionally contain no credentials, no personal data and no live resource IDs.

import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

const invoiceHtml = readFileSync(join(here, 'invoice-template.hbs'), 'utf8');

const RENDERDOCK = 'n8n-nodes-renderdock.renderdock';
const RENDERDOCK_VERSION_TESTED = '0.1.5';

// Deterministic UUID-shaped ids so rebuilds produce stable diffs.
const nodeId = (seed) => {
	const h = createHash('sha1').update(seed).digest('hex');
	return [h.slice(0, 8), h.slice(8, 12), `4${h.slice(13, 16)}`, `a${h.slice(17, 20)}`, h.slice(20, 32)].join('-');
};

const sticky = (seed, name, position, width, height, color, content) => ({
	parameters: { content, height, width, color },
	type: 'n8n-nodes-base.stickyNote',
	typeVersion: 1,
	position,
	id: nodeId(seed),
	name,
});

const chain = (names) =>
	Object.fromEntries(
		names.slice(0, -1).map((name, i) => [
			name,
			{ main: [[{ node: names[i + 1], type: 'main', index: 0 }]] },
		]),
	);

const workflow = (name, seed, nodes, chainNames) => ({
	name,
	nodes,
	pinData: {},
	connections: chain(chainNames),
	active: false,
	settings: { executionOrder: 'v1' },
	versionId: nodeId(`version:${seed}`),
	meta: { templateCredsSetupCompleted: false },
	tags: [],
});

// ---------------------------------------------------------------------------
// Template 1 — Invoice PDF from form submission
// ---------------------------------------------------------------------------

const invoiceNote = `### How it works
This workflow turns a simple web form into a branded PDF invoice. When someone submits the form (invoice number, client, line item, quantity, unit price), the workflow merges the form data with your seller details from "Invoice settings", calculates subtotal, tax and total in the "Build invoice data" code node, and asks RenderDock to render a print-ready A4 PDF using a built-in Handlebars invoice template. The finished file is saved to the folder you set in "Invoice settings".

### Setup
1. Install the community node n8n-nodes-renderdock (tested with v${RENDERDOCK_VERSION_TESTED}; verified community node, available on n8n Cloud and self-hosted).
2. Get a free API key at https://renderdock.dev (200 renders/month) and create RenderDock API credentials in the "Render invoice PDF" node.
3. Open "Invoice settings" and replace the seller name, tagline, address, email, website, currency code (ISO 4217), tax rate, payment terms and output folder. The output folder must exist and be inside n8n's allowed directory (~/.n8n-files by default; on the official Docker image that is /home/node/.n8n-files, e.g. /home/node/.n8n-files/renderdock-out). Create it before the first run.
4. Open the Form Trigger URL or submit the form, and check the PDF in the output folder.

### Customization
Add form fields to capture more line items, or replace the form with a Google Sheets trigger to generate invoices from rows. On n8n Cloud, replace the final disk node with Gmail, Google Drive or Send Email (the PDF binary property is named "data").`;

const INVOICE_CODE = `// Merge the submitted form fields with the settings coming from "Invoice settings".
const d = $input.first().json;

const quantity = Number(d.quantity) || 1;
const unitPrice = Number(d.unitPrice) || 0;
const taxRate = Number(d.taxRate) || 0;
const currency = String(d.currency || 'USD');

const money = (value) => {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
  } catch (e) {
    return currency + ' ' + value.toFixed(2);
  }
};

const subtotal = quantity * unitPrice;
const tax = subtotal * taxRate / 100;
const total = subtotal + tax;

const issuedDate = new Date();
const dueDate = new Date(issuedDate.getTime() + 14 * 24 * 60 * 60 * 1000);
const fmtDate = (date) => date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

return [{
  json: {
    number: String(d.invoiceNumber),
    issued: fmtDate(issuedDate),
    dueDate: fmtDate(dueDate),
    seller: {
      name: d.sellerName,
      tagline: d.sellerTagline,
      address: String(d.sellerAddress || '').split('\\n').filter(Boolean),
      email: d.sellerEmail,
      website: d.sellerWebsite,
    },
    buyer: {
      name: d.clientName,
      email: d.clientEmail || '',
    },
    items: [{
      description: d.description,
      quantity: String(quantity),
      unitPrice: money(unitPrice),
      amount: money(subtotal),
    }],
    subtotal: money(subtotal),
    taxLabel: 'Tax',
    taxRate: taxRate + '%',
    tax: tax > 0 ? money(tax) : '',
    total: money(total),
    paymentTerms: d.paymentTerms || '',
  },
}];`;

const invoiceWorkflow = workflow(
	'Invoice PDF from form submission',
	'invoice',
	[
		sticky('invoice:overview', 'Overview note', [0, -560], 640, 440, 1, invoiceNote),
		sticky(
			'invoice:section-collect',
			'Section note - collect',
			[0, -115],
			500,
			100,
			7,
			'## Collect invoice details\nForm Trigger collects the invoice fields. Invoice settings holds the seller details and defaults you edit.',
		),
		sticky(
			'invoice:section-render',
			'Section note - render',
			[520, -115],
			500,
			100,
			7,
			'## Build and render the invoice\nCode calculates totals and currency formats. RenderDock renders the Handlebars invoice template as a PDF.',
		),
		sticky(
			'invoice:section-save',
			'Section note - save',
			[1040, -115],
			320,
			100,
			7,
			'## Save the PDF\nThe rendered PDF binary is written to the output folder set in Invoice settings.',
		),
		{
			parameters: {
				formTitle: 'Invoice request',
				formDescription:
					'Enter the invoice details. Submitting the form renders a branded PDF invoice.',
				formFields: {
					values: [
						{
							fieldName: 'invoiceNumber',
							fieldLabel: 'Invoice number',
							placeholder: 'INV-2026-0142',
							requiredField: true,
						},
						{
							fieldName: 'clientName',
							fieldLabel: 'Client name',
							placeholder: 'Lumen Analytics Ltd',
							requiredField: true,
						},
						{
							fieldName: 'clientEmail',
							fieldLabel: 'Client email',
							placeholder: 'billing@client.example',
							fieldType: 'email',
						},
						{
							fieldName: 'description',
							fieldLabel: 'Line item description',
							placeholder: 'Design retainer - November',
							requiredField: true,
						},
						{
							fieldName: 'quantity',
							fieldLabel: 'Quantity',
							fieldType: 'number',
							defaultValue: '1',
							requiredField: true,
						},
						{
							fieldName: 'unitPrice',
							fieldLabel: 'Unit price',
							fieldType: 'number',
							placeholder: '1200',
							requiredField: true,
						},
					],
				},
				responseMode: 'onReceived',
				options: {},
			},
			type: 'n8n-nodes-base.formTrigger',
			typeVersion: 2.5,
			position: [0, 0],
			id: nodeId('invoice:form-trigger'),
			webhookId: nodeId('invoice:form-trigger-webhook'),
			name: 'Invoice request form',
		},
		{
			parameters: {
				assignments: {
					assignments: [
						{
							id: nodeId('invoice:assign:sellerName'),
							name: 'sellerName',
							value: 'Northwind Studio',
							type: 'string',
						},
						{
							id: nodeId('invoice:assign:sellerTagline'),
							name: 'sellerTagline',
							value: 'Design & engineering studio',
							type: 'string',
						},
						{
							id: nodeId('invoice:assign:sellerAddress'),
							name: 'sellerAddress',
							value: '1 Example Street, Berlin 10115, Germany',
							type: 'string',
						},
						{
							id: nodeId('invoice:assign:sellerEmail'),
							name: 'sellerEmail',
							value: 'billing@northwind.example',
							type: 'string',
						},
						{
							id: nodeId('invoice:assign:sellerWebsite'),
							name: 'sellerWebsite',
							value: 'northwind.example',
							type: 'string',
						},
						{
							id: nodeId('invoice:assign:currency'),
							name: 'currency',
							value: 'USD',
							type: 'string',
						},
						{
							id: nodeId('invoice:assign:taxRate'),
							name: 'taxRate',
							value: '8',
							type: 'number',
						},
						{
							id: nodeId('invoice:assign:paymentTerms'),
							name: 'paymentTerms',
							value: 'Bank transfer within 14 days.',
							type: 'string',
						},
						{
							id: nodeId('invoice:assign:outputFolder'),
							name: 'outputFolder',
							value: '/home/node/.n8n-files/renderdock-out',
							type: 'string',
						},
					],
				},
				includeOtherFields: true,
				options: {},
			},
			type: 'n8n-nodes-base.set',
			typeVersion: 3.4,
			position: [260, 0],
			id: nodeId('invoice:settings'),
			name: 'Invoice settings',
		},
		{
			parameters: {
				mode: 'runOnceForAllItems',
				jsCode: INVOICE_CODE,
			},
			type: 'n8n-nodes-base.code',
			typeVersion: 2,
			position: [520, 0],
			id: nodeId('invoice:code'),
			name: 'Build invoice data',
		},
		{
			parameters: {
				resource: 'template',
				template: invoiceHtml,
				additionalFields: { data: '={{ $json }}' },
				format: 'pdf',
				paper: 'A4',
				filename: "={{ 'invoice-' + $json.number }}",
			},
			type: RENDERDOCK,
			typeVersion: 1,
			position: [780, 0],
			id: nodeId('invoice:renderdock'),
			name: 'Render invoice PDF',
		},
		{
			parameters: {
				operation: 'write',
				fileName:
					"={{ $('Invoice settings').first().json.outputFolder + '/' + $json.filename }}",
				dataPropertyName: 'data',
				options: {},
			},
			type: 'n8n-nodes-base.readWriteFile',
			typeVersion: 1.1,
			position: [1040, 0],
			id: nodeId('invoice:save'),
			name: 'Save PDF to disk',
		},
	],
	['Invoice request form', 'Invoice settings', 'Build invoice data', 'Render invoice PDF', 'Save PDF to disk'],
);

// ---------------------------------------------------------------------------
// Template 2 — Daily RSS digest as PDF
// ---------------------------------------------------------------------------

const digestNote = `### How it works
This workflow builds a daily newspaper-style PDF digest from any RSS feed. On schedule, it reads the feed configured in "Digest settings", keeps the newest items (10 by default), converts them into a Markdown digest with linked titles and dates, and asks RenderDock to render it as a clean A4 PDF. The PDF is saved to the folder set in "Digest settings".

### Setup
1. Install the community node n8n-nodes-renderdock (tested with v${RENDERDOCK_VERSION_TESTED}; verified community node, available on n8n Cloud and self-hosted).
2. Get a free API key at https://renderdock.dev (200 renders/month) and create RenderDock API credentials in the "Render digest PDF" node.
3. Open "Digest settings": set feedUrl to any RSS feed (defaults to Hacker News), maxItems, digestTitle and outputFolder. The output folder must exist and be inside n8n's allowed directory (~/.n8n-files by default; on the official Docker image that is /home/node/.n8n-files, e.g. /home/node/.n8n-files/renderdock-out). Create it before the first run.
4. Execute the workflow once manually to test, then activate it.

### Customization
Add more feeds by duplicating the RSS read step, or switch the schedule to weekly. On n8n Cloud, replace the final disk node with Gmail, Google Drive or Send Email (the PDF binary property is named "data").`;

const DIGEST_CODE = `// Turn the RSS items that reached this node into one Markdown document.
const settings = $('Digest settings').first().json;
const items = $input.all();

const lines = [];
lines.push('# ' + settings.digestTitle);
lines.push('');
lines.push('_Generated on ' + new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) + '_');
lines.push('');
lines.push('## Top stories');
lines.push('');

items.forEach(function (item, index) {
  const it = item.json;
  const title = String(it.title || 'Untitled').trim().replace(/[\\r\\n]+/g, ' ');
  const link = it.link ? String(it.link).trim() : '';
  const date = it.isoDate
    ? new Date(it.isoDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : '';
  const headline = link ? '[' + title + '](' + link + ')' : title;
  lines.push((index + 1) + '. ' + headline + (date ? ' — ' + date : ''));
});

lines.push('');
lines.push('---');
lines.push('');
lines.push('Source: ' + settings.feedUrl);

return [{ json: { markdown: lines.join('\\n') } }];`;

const digestWorkflow = workflow(
	'Daily RSS digest as PDF',
	'digest',
	[
		sticky('digest:overview', 'Overview note', [0, -560], 640, 440, 1, digestNote),
		sticky(
			'digest:section-fetch',
			'Section note - fetch',
			[0, -115],
			900,
			100,
			7,
			'## Fetch the feed\nReads the RSS feed on a schedule, then keeps only the newest items.',
		),
		sticky(
			'digest:section-build',
			'Section note - build',
			[960, -115],
			250,
			100,
			7,
			'## Build the digest\nTurns the RSS items into a Markdown list with links.',
		),
		sticky(
			'digest:section-render',
			'Section note - render',
			[1220, -115],
			460,
			100,
			7,
			'## Render and save the PDF\nRenderDock renders the Markdown to PDF; the file is written to the output folder.',
		),
		{
			parameters: {
				rule: {
					interval: [
						{ field: 'days', daysInterval: 1, triggerAtHour: 8, triggerAtMinute: 0 },
					],
				},
			},
			type: 'n8n-nodes-base.scheduleTrigger',
			typeVersion: 1.4,
			position: [0, 0],
			id: nodeId('digest:schedule'),
			name: 'Daily schedule',
		},
		{
			parameters: {
				mode: 'raw',
				jsonOutput: JSON.stringify(
					{
						feedUrl: 'https://news.ycombinator.com/rss',
						maxItems: 10,
						digestTitle: 'Daily Tech Digest',
						outputFolder: '/home/node/.n8n-files/renderdock-out',
					},
					null,
					2,
				),
				options: {},
			},
			type: 'n8n-nodes-base.set',
			typeVersion: 3.4,
			position: [240, 0],
			id: nodeId('digest:settings'),
			name: 'Digest settings',
		},
		{
			parameters: {
				url: '={{ $json.feedUrl }}',
				options: {},
			},
			type: 'n8n-nodes-base.rssFeedRead',
			typeVersion: 1.2,
			position: [480, 0],
			id: nodeId('digest:rss'),
			name: 'Read RSS feed',
		},
		{
			parameters: {
				maxItems: "={{ $('Digest settings').first().json.maxItems }}",
				keep: 'firstItems',
			},
			type: 'n8n-nodes-base.limit',
			typeVersion: 1,
			position: [720, 0],
			id: nodeId('digest:limit'),
			name: 'Keep newest items',
		},
		{
			parameters: {
				mode: 'runOnceForAllItems',
				jsCode: DIGEST_CODE,
			},
			type: 'n8n-nodes-base.code',
			typeVersion: 2,
			position: [960, 0],
			id: nodeId('digest:code'),
			name: 'Build digest Markdown',
		},
		{
			parameters: {
				resource: 'markdown',
				markdown: '={{ $json.markdown }}',
				format: 'pdf',
				paper: 'A4',
				filename: "={{ 'daily-digest-' + $now.format('yyyy-MM-dd') }}",
			},
			type: RENDERDOCK,
			typeVersion: 1,
			position: [1200, 0],
			id: nodeId('digest:renderdock'),
			name: 'Render digest PDF',
		},
		{
			parameters: {
				operation: 'write',
				fileName:
					"={{ $('Digest settings').first().json.outputFolder + '/' + $json.filename }}",
				dataPropertyName: 'data',
				options: {},
			},
			type: 'n8n-nodes-base.readWriteFile',
			typeVersion: 1.1,
			position: [1440, 0],
			id: nodeId('digest:save'),
			name: 'Save PDF to disk',
		},
	],
	[
		'Daily schedule',
		'Digest settings',
		'Read RSS feed',
		'Keep newest items',
		'Build digest Markdown',
		'Render digest PDF',
		'Save PDF to disk',
	],
);

// ---------------------------------------------------------------------------
// Template 3 — Scheduled web page PDF archive
// ---------------------------------------------------------------------------

const archiveNote = `### How it works
This workflow keeps a scheduled PDF archive of web pages. On schedule it reads the page list (url and filename pairs) from "Archive settings", splits it into one item per page, and asks RenderDock to capture each public URL as an A4 PDF. Every file is saved to the output folder with the filename you chose, for example hacker-news-front-page.pdf.

### Setup
1. Install the community node n8n-nodes-renderdock (tested with v${RENDERDOCK_VERSION_TESTED}; verified community node, available on n8n Cloud and self-hosted).
2. Get a free API key at https://renderdock.dev (200 renders/month) and create RenderDock API credentials in the "Render page to PDF" node.
3. Open "Archive settings" and edit the pages list: each entry needs a public url and a filename (without extension). Set outputFolder to an existing folder inside n8n's allowed directory (~/.n8n-files by default; on the official Docker image that is /home/node/.n8n-files, e.g. /home/node/.n8n-files/renderdock-out) and create it first. Private and internal addresses are blocked by RenderDock.
4. Execute the workflow once manually to test, then activate it.

### Customization
Change the Schedule Trigger to weekly or add more pages. Switch the RenderDock node from PDF to PNG if you want screenshots. On n8n Cloud, replace the final disk node with Google Drive or Send Email (the file binary property is named "data").`;

const archiveWorkflow = workflow(
	'Scheduled web page PDF archive',
	'archive',
	[
		sticky('archive:overview', 'Overview note', [0, -560], 640, 440, 1, archiveNote),
		sticky(
			'archive:section-list',
			'Section note - list',
			[0, -115],
			740,
			100,
			7,
			'## Schedule and page list\nRuns on a schedule and expands the page list from Archive settings into one item per page.',
		),
		sticky(
			'archive:section-render',
			'Section note - render',
			[760, -115],
			520,
			100,
			7,
			'## Render each page\nRenderDock captures every public URL as an A4 PDF, then the file is written to the output folder.',
		),
		{
			parameters: {
				rule: {
					interval: [
						{ field: 'days', daysInterval: 1, triggerAtHour: 7, triggerAtMinute: 0 },
					],
				},
			},
			type: 'n8n-nodes-base.scheduleTrigger',
			typeVersion: 1.4,
			position: [0, 0],
			id: nodeId('archive:schedule'),
			name: 'Daily schedule',
		},
		{
			parameters: {
				mode: 'raw',
				jsonOutput: JSON.stringify(
					{
						pages: [
							{
								url: 'https://news.ycombinator.com/',
								filename: 'hacker-news-front-page',
							},
							{
								url: 'https://renderdock.dev/pricing/',
								filename: 'renderdock-pricing',
							},
						],
						outputFolder: '/home/node/.n8n-files/renderdock-out',
					},
					null,
					2,
				),
				options: {},
			},
			type: 'n8n-nodes-base.set',
			typeVersion: 3.4,
			position: [260, 0],
			id: nodeId('archive:settings'),
			name: 'Archive settings',
		},
		{
			parameters: {
				fieldToSplitOut: 'pages',
				options: {},
			},
			type: 'n8n-nodes-base.splitOut',
			typeVersion: 1.1,
			position: [520, 0],
			id: nodeId('archive:splitout'),
			name: 'Split page list',
		},
		{
			parameters: {
				resource: 'url',
				url: '={{ $json.url }}',
				format: 'pdf',
				paper: 'A4',
				filename: '={{ $json.filename }}',
			},
			type: RENDERDOCK,
			typeVersion: 1,
			position: [780, 0],
			id: nodeId('archive:renderdock'),
			name: 'Render page to PDF',
		},
		{
			parameters: {
				operation: 'write',
				fileName:
					"={{ $('Archive settings').first().json.outputFolder + '/' + $json.filename }}",
				dataPropertyName: 'data',
				options: {},
			},
			type: 'n8n-nodes-base.readWriteFile',
			typeVersion: 1.1,
			position: [1040, 0],
			id: nodeId('archive:save'),
			name: 'Save PDF to disk',
		},
	],
	['Daily schedule', 'Archive settings', 'Split page list', 'Render page to PDF', 'Save PDF to disk'],
);

// ---------------------------------------------------------------------------

const outputs = [
	['01-invoice-from-form.json', invoiceWorkflow],
	['02-rss-digest-pdf.json', digestWorkflow],
	['03-webpage-pdf-archive.json', archiveWorkflow],
];

for (const [fileName, wf] of outputs) {
	writeFileSync(join(here, fileName), JSON.stringify(wf, null, 2) + '\n', 'utf8');
	console.log('wrote', fileName, `(${wf.nodes.length} nodes)`);
}
