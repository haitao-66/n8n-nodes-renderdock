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

const workflow = (name, seed, nodes, connections) => ({
	name,
	nodes,
	pinData: {},
	connections: Array.isArray(connections) ? chain(connections) : connections,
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
This workflow turns a web form into a branded PDF invoice and emails it to the client. The "Invoice request form" collects the invoice number, client details and line items: one main item plus optional extra lines, one per line as description | quantity | unit price. "Invoice settings" holds the seller details, currency, tax rate, due days, payment terms and output folder you edit once. "Build invoice data" parses the line items, checks the request, calculates subtotal, tax and total, and prepares the data for the Handlebars invoice template. Valid requests are rendered to a print-ready A4 PDF by RenderDock, saved to your output folder and emailed to the client as an attachment. Invalid requests end on a page that lists the fields to fix; render or email failures end on a page that explains what happened.

### Setup
1. Install the community node n8n-nodes-renderdock (tested with v${RENDERDOCK_VERSION_TESTED}; verified community node, available on n8n Cloud and self-hosted).
2. Get a free API key at https://renderdock.dev (200 renders/month) and add RenderDock API credentials to "Render invoice PDF".
3. Connect SMTP credentials to "Email invoice to client".
4. Open "Invoice settings" and replace the seller details, currency, tax rate, due days and output folder. The output folder must exist inside n8n's allowed directory (~/.n8n-files by default; on the official Docker image that is /home/node/.n8n-files, for example /home/node/.n8n-files/renderdock-out).
5. Submit the form with valid data and check the PDF, the email and the completion page. Submit quantity 0 to see the error page.

### Customization
Add form fields for your invoice layout, change the email subject or body, or replace "Save PDF to disk" with Google Drive on n8n Cloud.`;

const INVOICE_CODE = `// Merge the submitted form fields with the settings coming from "Invoice settings".
const d = $input.first().json;

const quantity = Number(d.quantity);
const unitPrice = Number(d.unitPrice);
const taxRate = Number(d.taxRate);
const dueDays = Number(d.dueDays);
const currency = String(d.currency || 'USD');
const problems = [];

const filled = (value) => value !== undefined && value !== null && String(value).trim() !== '';

if (!filled(d.invoiceNumber)) problems.push('Invoice number is required.');
if (!filled(d.clientName)) problems.push('Client name is required.');
const clientEmail = String(d.clientEmail || '').trim();
if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(clientEmail)) problems.push('A valid client email is required.');
if (!filled(d.description)) problems.push('Line item description is required.');
if (!Number.isFinite(quantity) || quantity <= 0) problems.push('Quantity must be a positive number.');
if (!Number.isFinite(unitPrice) || unitPrice < 0) problems.push('Unit price must be zero or more.');
if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) problems.push('Tax rate must be between 0 and 100.');
if (!Number.isFinite(dueDays) || dueDays < 0) problems.push('Due days must be zero or more.');

// Optional extra line items: one per line as "description | quantity | unit price".
const extraItems = [];
const extraRaw = String(d.extraItems || '').trim();
if (extraRaw) {
  extraRaw.split(/\\r?\\n/).filter((line) => line.trim()).forEach((line, index) => {
    const parts = line.split('|').map((part) => part.trim());
    const qty = Number(parts[1]);
    const price = Number(parts[2]);
    if (parts.length !== 3 || !parts[0] || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(price) || price < 0) {
      problems.push('Extra line ' + (index + 1) + ': use "description | quantity | unit price".');
      return;
    }
    extraItems.push({ description: parts[0], quantity: qty, unitPrice: price });
  });
}

const money = (value) => {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(value);
  } catch (e) {
    return currency + ' ' + value.toFixed(2);
  }
};

const rawItems = [
  {
    description: String(d.description || ''),
    quantity: Number.isFinite(quantity) ? quantity : 1,
    unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
  },
].concat(extraItems);

let subtotalValue = 0;
const items = rawItems.map((item) => {
  const amount = item.quantity * item.unitPrice;
  subtotalValue += amount;
  return {
    description: item.description,
    quantity: String(item.quantity),
    unitPrice: money(item.unitPrice),
    amount: money(amount),
  };
});

const safeTaxRate = Number.isFinite(taxRate) ? taxRate : 0;
const taxValue = subtotalValue * safeTaxRate / 100;
const totalValue = subtotalValue + taxValue;

const issuedDate = new Date();
const dueDate = new Date(issuedDate.getTime() + (Number.isFinite(dueDays) ? dueDays : 14) * 24 * 60 * 60 * 1000);
const fmtDate = (date) => date.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

return [{
  json: {
    valid: problems.length === 0,
    problems,
    number: String(d.invoiceNumber || ''),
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
      name: d.clientName || '',
      email: clientEmail,
    },
    clientEmail,
    items,
    subtotal: money(subtotalValue),
    taxLabel: 'Tax',
    taxRate: safeTaxRate + '%',
    tax: taxValue > 0 ? money(taxValue) : '',
    total: money(totalValue),
    paymentTerms: d.paymentTerms || '',
  },
}];`;

const formEndingNode = (seed, name, position, title, message) => ({
	parameters: {
		operation: 'completion',
		respondWith: 'text',
		completionTitle: title,
		completionMessage: message,
		options: {},
	},
	type: 'n8n-nodes-base.form',
	typeVersion: 2.5,
	position,
	id: nodeId(seed),
	name,
});

const invoiceWorkflow = workflow(
	'Invoice PDF from form submission',
	'invoice',
	[
		sticky('invoice:overview', 'Overview note', [0, -740], 760, 540, 1, invoiceNote),
		sticky(
			'invoice:section-collect',
			'Section note - collect',
			[0, -130],
			480,
			110,
			7,
			'## Collect the invoice request\nForm Trigger collects the fields. Invoice settings holds the seller details, tax rate, due days, payment terms and output folder.',
		),
		sticky(
			'invoice:section-build',
			'Section note - validate',
			[480, -130],
			480,
			110,
			7,
			'## Validate and build the invoice\nCode parses extra line items, checks the input and calculates totals. Invalid requests end on a page that lists what to fix.',
		),
		sticky(
			'invoice:section-render',
			'Section note - render',
			[960, -130],
			760,
			110,
			7,
			'## Render, save and email\nRenderDock renders the Handlebars template to PDF, the file is saved and emailed to the client. Render and email failures end on their own explanation pages.',
		),
		sticky(
			'invoice:video',
			'Video walkthrough',
			[800, -740],
			360,
			250,
			4,
			'### Video walkthrough\n@[youtube](RUginIbuRw8)',
		),
		{
			parameters: {
				formTitle: 'Invoice request',
				formDescription:
					'Enter the invoice details. Submitting the form renders a branded PDF invoice and emails it to the client.',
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
							placeholder: 'client@example.com',
							fieldType: 'email',
							requiredField: true,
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
						{
							fieldName: 'extraItems',
							fieldLabel: 'Extra line items (optional)',
							fieldType: 'textarea',
							placeholder: 'Web audit | 1 | 250 - one per line: description | quantity | unit price',
						},
					],
				},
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
							value: 'billing@example.com',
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
							id: nodeId('invoice:assign:dueDays'),
							name: 'dueDays',
							value: '14',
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
			position: [240, 0],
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
			position: [480, 0],
			id: nodeId('invoice:code'),
			name: 'Build invoice data',
		},
		{
			parameters: {
				conditions: {
					options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
					conditions: [
						{
							id: nodeId('invoice:if:valid'),
							leftValue: '={{ $json.valid }}',
							rightValue: '',
							operator: { type: 'boolean', operation: 'true', singleValue: true },
						},
					],
					combinator: 'and',
				},
				options: {},
			},
			type: 'n8n-nodes-base.if',
			typeVersion: 2.4,
			position: [720, 0],
			id: nodeId('invoice:if'),
			name: 'Request valid?',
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
			position: [960, 0],
			id: nodeId('invoice:renderdock'),
			name: 'Render invoice PDF',
			onError: 'continueErrorOutput',
		},
		{
			parameters: {
				operation: 'write',
				fileName: "={{ $('Invoice settings').first().json.outputFolder + '/' + $json.filename }}",
				dataPropertyName: 'data',
				options: {},
			},
			type: 'n8n-nodes-base.readWriteFile',
			typeVersion: 1.1,
			position: [1200, 0],
			id: nodeId('invoice:save'),
			name: 'Save PDF to disk',
		},
		{
			parameters: {
				fromEmail:
					"={{ $('Invoice settings').first().json.sellerName + ' <' + $('Invoice settings').first().json.sellerEmail + '>' }}",
				toEmail: "={{ $('Build invoice data').first().json.clientEmail }}",
				subject:
					"={{ 'Invoice ' + $('Build invoice data').first().json.number + ' from ' + $('Invoice settings').first().json.sellerName }}",
				emailFormat: 'text',
				text: "={{ 'Hello ' + $('Build invoice data').first().json.buyer.name + ',\\n\\nPlease find attached invoice ' + $('Build invoice data').first().json.number + ' for ' + $('Build invoice data').first().json.total + ', due ' + $('Build invoice data').first().json.dueDate + '.\\n\\n' + $('Invoice settings').first().json.paymentTerms + '\\n\\nThank you,\\n' + $('Invoice settings').first().json.sellerName }}",
				options: { fileAttachments: 'data' },
			},
			type: 'n8n-nodes-base.emailSend',
			typeVersion: 2.1,
			position: [1440, 0],
			id: nodeId('invoice:email'),
			name: 'Email invoice to client',
			onError: 'continueErrorOutput',
		},
		formEndingNode(
			'invoice:end-sent',
			'Show invoice sent',
			[1680, 0],
			"=Invoice {{ $('Build invoice data').first().json.number }} sent",
			"=An email with the PDF invoice was sent to {{ $('Build invoice data').first().json.clientEmail }}. The file was saved to {{ $('Save PDF to disk').first().json.fileName }}.",
		),
		formEndingNode(
			'invoice:end-invalid',
			'Show request error',
			[720, 260],
			'Invoice not created',
			"={{ 'Nothing was rendered or sent. Fix these fields and submit the form again: ' + $json.problems.join(' ') }}",
		),
		formEndingNode(
			'invoice:end-render-error',
			'Show render error',
			[960, 260],
			'Could not render the invoice',
			'RenderDock could not render the PDF, so nothing was saved or emailed. Check the RenderDock API credentials and your RenderDock account, then submit the form again.',
		),
		formEndingNode(
			'invoice:end-email-error',
			'Show email warning',
			[1440, 260],
			'Invoice saved, but the email was not sent',
			"=Invoice {{ $('Build invoice data').first().json.number }} was rendered and saved to {{ $('Save PDF to disk').first().json.fileName }}, but the email to {{ $('Build invoice data').first().json.clientEmail }} could not be sent. Check the SMTP credential on \"Email invoice to client\", then send the PDF manually.",
		),
	],
	{
		'Invoice request form': { main: [[{ node: 'Invoice settings', type: 'main', index: 0 }]] },
		'Invoice settings': { main: [[{ node: 'Build invoice data', type: 'main', index: 0 }]] },
		'Build invoice data': { main: [[{ node: 'Request valid?', type: 'main', index: 0 }]] },
		'Request valid?': {
			main: [
				[{ node: 'Render invoice PDF', type: 'main', index: 0 }],
				[{ node: 'Show request error', type: 'main', index: 0 }],
			],
		},
		'Render invoice PDF': {
			main: [
				[{ node: 'Save PDF to disk', type: 'main', index: 0 }],
				[{ node: 'Show render error', type: 'main', index: 0 }],
			],
		},
		'Save PDF to disk': { main: [[{ node: 'Email invoice to client', type: 'main', index: 0 }]] },
		'Email invoice to client': {
			main: [
				[{ node: 'Show invoice sent', type: 'main', index: 0 }],
				[{ node: 'Show email warning', type: 'main', index: 0 }],
			],
		},
	},
);

// ---------------------------------------------------------------------------
// Template 2 — Daily RSS digest as PDF
// ---------------------------------------------------------------------------

const digestNote = `### How it works
This workflow emails a daily newspaper-style PDF digest of any RSS feed. On schedule, it reads the feed configured in "Digest settings" and keeps the newest items (10 by default). "Build digest Markdown" converts them into a Markdown digest with linked titles and dates, and stops the run when the feed has no items. RenderDock renders the Markdown to a clean A4 PDF, the file is saved to your output folder, and "Email digest" sends the PDF to the recipient as an attachment. If the feed cannot be read or RenderDock cannot render the PDF, "Send failure alert" emails the alert address with the error instead of failing silently.

### Setup
1. Install the community node n8n-nodes-renderdock (tested with v${RENDERDOCK_VERSION_TESTED}; verified community node, available on n8n Cloud and self-hosted).
2. Get a free API key at https://renderdock.dev (200 renders/month) and add RenderDock API credentials to "Render digest PDF".
3. Connect SMTP credentials to "Email digest" and "Send failure alert".
4. Open "Digest settings": set feedUrl to any RSS or Atom feed, maxItems, digestTitle, fromEmail, recipient, alertEmail and outputFolder. The output folder must exist inside n8n's allowed directory (~/.n8n-files by default; on the official Docker image that is /home/node/.n8n-files, for example /home/node/.n8n-files/renderdock-out).
5. Execute the workflow once manually to test, then activate it.

### Customization
Change the schedule, the number of stories or the digest title. On n8n Cloud, replace "Save PDF to disk" with Google Drive or delete it if the email is enough.`;

const DIGEST_CODE = `// Turn the RSS items that reached this node into one Markdown document.
const settings = $('Digest settings').first().json;
const items = $input.all().filter((item) => item.json && (item.json.title || item.json.link));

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

return [{
  json: {
    markdown: lines.join('\\n'),
    hasStories: items.length > 0,
    storyCount: items.length,
  },
}];`;

const digestWorkflow = workflow(
	'Daily RSS digest as PDF',
	'digest',
	[
		sticky('digest:overview', 'Overview note', [0, -740], 760, 540, 1, digestNote),
		sticky(
			'digest:section-fetch',
			'Section note - fetch',
			[0, -130],
			680,
			110,
			7,
			'## Fetch the feed\nRuns on schedule, reads the RSS feed and keeps the newest items. A feed error goes to "Send failure alert".',
		),
		sticky(
			'digest:section-build',
			'Section note - build',
			[720, -130],
			660,
			110,
			7,
			'## Build the digest\nTurns the items into Markdown with linked titles. An empty feed ends at "Skip empty digest" without rendering.',
		),
		sticky(
			'digest:section-render',
			'Section note - render',
			[1400, -130],
			760,
			110,
			7,
			'## Render, save and email\nRenderDock renders the Markdown to PDF, the file is saved and emailed to the recipient. Render errors go to "Send failure alert".',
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
						fromEmail: 'digest@example.com',
						recipient: 'reader@example.com',
						alertEmail: 'admin@example.com',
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
			onError: 'continueErrorOutput',
			alwaysOutputData: true,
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
				conditions: {
					options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
					conditions: [
						{
							id: nodeId('digest:if:stories'),
							leftValue: '={{ $json.hasStories }}',
							rightValue: '',
							operator: { type: 'boolean', operation: 'true', singleValue: true },
						},
					],
					combinator: 'and',
				},
				options: {},
			},
			type: 'n8n-nodes-base.if',
			typeVersion: 2.4,
			position: [1200, 0],
			id: nodeId('digest:if'),
			name: 'Has stories?',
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
			position: [1440, 0],
			id: nodeId('digest:renderdock'),
			name: 'Render digest PDF',
			onError: 'continueErrorOutput',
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
			position: [1680, 0],
			id: nodeId('digest:save'),
			name: 'Save PDF to disk',
		},
		{
			parameters: {
				fromEmail: "={{ $('Digest settings').first().json.fromEmail }}",
				toEmail: "={{ $('Digest settings').first().json.recipient }}",
				subject:
					"={{ $('Digest settings').first().json.digestTitle + ' - ' + $now.format('yyyy-MM-dd') }}",
				emailFormat: 'text',
				text: "={{ 'Hi,\\n\\nYour PDF digest is attached (' + $json.filename + ').\\n\\nGenerated from ' + $('Digest settings').first().json.feedUrl }}",
				options: { fileAttachments: 'data' },
			},
			type: 'n8n-nodes-base.emailSend',
			typeVersion: 2.1,
			position: [1920, 0],
			id: nodeId('digest:email'),
			name: 'Email digest',
		},
		{
			parameters: {},
			type: 'n8n-nodes-base.noOp',
			typeVersion: 1,
			position: [1200, 260],
			id: nodeId('digest:skip'),
			name: 'Skip empty digest',
		},
		{
			parameters: {
				fromEmail: "={{ $('Digest settings').first().json.fromEmail }}",
				toEmail: "={{ $('Digest settings').first().json.alertEmail }}",
				subject: 'Daily RSS digest failed',
				emailFormat: 'text',
				text: "={{ 'The daily RSS digest for ' + $('Digest settings').first().json.feedUrl + ' did not finish, so no digest PDF was saved or emailed today.\\n\\nReason: ' + $json.error + '\\n\\nCheck feedUrl in \"Digest settings\", the RenderDock credentials on \"Render digest PDF\" and the latest execution log, then run the workflow again.' }}",
				options: {},
			},
			type: 'n8n-nodes-base.emailSend',
			typeVersion: 2.1,
			position: [960, 260],
			id: nodeId('digest:alert'),
			name: 'Send failure alert',
		},
	],
	{
		'Daily schedule': { main: [[{ node: 'Digest settings', type: 'main', index: 0 }]] },
		'Digest settings': { main: [[{ node: 'Read RSS feed', type: 'main', index: 0 }]] },
		'Read RSS feed': {
			main: [
				[{ node: 'Keep newest items', type: 'main', index: 0 }],
				[{ node: 'Send failure alert', type: 'main', index: 0 }],
			],
		},
		'Keep newest items': { main: [[{ node: 'Build digest Markdown', type: 'main', index: 0 }]] },
		'Build digest Markdown': { main: [[{ node: 'Has stories?', type: 'main', index: 0 }]] },
		'Has stories?': {
			main: [
				[{ node: 'Render digest PDF', type: 'main', index: 0 }],
				[{ node: 'Skip empty digest', type: 'main', index: 0 }],
			],
		},
		'Render digest PDF': {
			main: [
				[{ node: 'Save PDF to disk', type: 'main', index: 0 }],
				[{ node: 'Send failure alert', type: 'main', index: 0 }],
			],
		},
		'Save PDF to disk': { main: [[{ node: 'Email digest', type: 'main', index: 0 }]] },
	},
);

// ---------------------------------------------------------------------------
// Template 3 — Scheduled web page PDF archive
// ---------------------------------------------------------------------------

const archiveNote = `### How it works
This workflow keeps a daily PDF archive of web pages. On schedule, "Archive settings" provides the page list (url and filename pairs), the email addresses and the output folder. The workflow checks that the page list is not empty, splits it into one item per page and asks RenderDock to capture each public URL as an A4 PDF. Every file is saved to the output folder with the date appended (for example hacker-news-front-page-2026-12-18.pdf) so daily runs do not overwrite earlier copies, and then emailed to the recipient as an attachment. If RenderDock cannot render a page (for example a private address, a broken URL or an API error), "Send failure alert" emails the alert address with the error instead of failing silently.

### Setup
1. Install the community node n8n-nodes-renderdock (tested with v${RENDERDOCK_VERSION_TESTED}; verified community node, available on n8n Cloud and self-hosted).
2. Get a free API key at https://renderdock.dev (200 renders/month) and add RenderDock API credentials to "Render page to PDF".
3. Connect SMTP credentials to "Email archived PDF" and "Send failure alert".
4. Open "Archive settings" and edit the pages list (each entry needs a public url and a filename without extension), fromEmail, recipient, alertEmail and outputFolder. The output folder must exist inside n8n's allowed directory (~/.n8n-files by default; on the official Docker image that is /home/node/.n8n-files, for example /home/node/.n8n-files/renderdock-out). Private and internal addresses are blocked by RenderDock.
5. Execute the workflow once manually to test, then activate it.

### Customization
Change the schedule or add more pages. Switch the RenderDock node from PDF to PNG if you want screenshots. On n8n Cloud, replace "Save PDF to disk" with Google Drive or delete it if the email is enough.`;

const archiveWorkflow = workflow(
	'Scheduled web page PDF archive',
	'archive',
	[
		sticky('archive:overview', 'Overview note', [0, -740], 760, 540, 1, archiveNote),
		sticky(
			'archive:section-list',
			'Section note - list',
			[0, -130],
			680,
			110,
			7,
			'## Schedule and page list\nRuns on schedule and checks the page list in Archive settings. An empty list ends at "No pages - skip".',
		),
		sticky(
			'archive:section-render',
			'Section note - render',
			[720, -130],
			960,
			110,
			7,
			'## Render, save and email\nRenderDock captures each public URL as a dated A4 PDF, the file is saved and emailed to the recipient. Render errors go to "Send failure alert".',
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
						fromEmail: 'archive@example.com',
						recipient: 'records@example.com',
						alertEmail: 'admin@example.com',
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
			id: nodeId('archive:settings'),
			name: 'Archive settings',
		},
		{
			parameters: {
				conditions: {
					options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
					conditions: [
						{
							id: nodeId('archive:if:pages'),
							leftValue: '={{ Array.isArray($json.pages) && $json.pages.length > 0 }}',
							rightValue: '',
							operator: { type: 'boolean', operation: 'true', singleValue: true },
						},
					],
					combinator: 'and',
				},
				options: {},
			},
			type: 'n8n-nodes-base.if',
			typeVersion: 2.4,
			position: [480, 0],
			id: nodeId('archive:if'),
			name: 'Has pages to archive?',
		},
		{
			parameters: {
				fieldToSplitOut: 'pages',
				options: {},
			},
			type: 'n8n-nodes-base.splitOut',
			typeVersion: 1.1,
			position: [720, 0],
			id: nodeId('archive:splitout'),
			name: 'Split page list',
		},
		{
			parameters: {
				resource: 'url',
				url: '={{ $json.url }}',
				format: 'pdf',
				paper: 'A4',
				filename: "={{ $json.filename + '-' + $now.format('yyyy-MM-dd') }}",
			},
			type: RENDERDOCK,
			typeVersion: 1,
			position: [960, 0],
			id: nodeId('archive:renderdock'),
			name: 'Render page to PDF',
			onError: 'continueErrorOutput',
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
			position: [1200, 0],
			id: nodeId('archive:save'),
			name: 'Save PDF to disk',
		},
		{
			parameters: {
				fromEmail: "={{ $('Archive settings').first().json.fromEmail }}",
				toEmail: "={{ $('Archive settings').first().json.recipient }}",
				subject: "={{ 'Archived: ' + $('Split page list').item.json.url }}",
				emailFormat: 'text',
				text: "={{ 'The daily archive copy of ' + $('Split page list').item.json.url + ' is attached (' + $json.filename + ').' }}",
				options: { fileAttachments: 'data' },
			},
			type: 'n8n-nodes-base.emailSend',
			typeVersion: 2.1,
			position: [1440, 0],
			id: nodeId('archive:email'),
			name: 'Email archived PDF',
		},
		{
			parameters: {},
			type: 'n8n-nodes-base.noOp',
			typeVersion: 1,
			position: [480, 260],
			id: nodeId('archive:skip'),
			name: 'No pages - skip',
		},
		{
			parameters: {
				mode: 'runOnceForAllItems',
				jsCode: `// One alert email per run, listing every page that failed.
const items = $input.all();
const lines = items.map((item) => '- ' + (item.json.url || item.json.filename || 'page') + ': ' + (item.json.error || 'unknown error'));
return [{ json: { failedCount: items.length, summary: lines.join('\\n') } }];`,
			},
			type: 'n8n-nodes-base.code',
			typeVersion: 2,
			position: [960, 260],
			id: nodeId('archive:summary'),
			name: 'Summarize failed pages',
		},
		{
			parameters: {
				fromEmail: "={{ $('Archive settings').first().json.fromEmail }}",
				toEmail: "={{ $('Archive settings').first().json.alertEmail }}",
				subject: "={{ 'Web page archive: ' + $json.failedCount + ' page(s) could not be archived' }}",
				emailFormat: 'text',
				text: "={{ 'These pages could not be archived:\\n\\n' + $json.summary + '\\n\\nOther pages in the list were still archived. Check the URLs in \"Archive settings\", the RenderDock credentials on \"Render page to PDF\" and the latest execution log, then run the workflow again.' }}",
				options: {},
			},
			type: 'n8n-nodes-base.emailSend',
			typeVersion: 2.1,
			position: [1200, 260],
			id: nodeId('archive:alert'),
			name: 'Send failure alert',
		},
	],
	{
		'Daily schedule': { main: [[{ node: 'Archive settings', type: 'main', index: 0 }]] },
		'Archive settings': { main: [[{ node: 'Has pages to archive?', type: 'main', index: 0 }]] },
		'Has pages to archive?': {
			main: [
				[{ node: 'Split page list', type: 'main', index: 0 }],
				[{ node: 'No pages - skip', type: 'main', index: 0 }],
			],
		},
		'Split page list': { main: [[{ node: 'Render page to PDF', type: 'main', index: 0 }]] },
		'Render page to PDF': {
			main: [
				[{ node: 'Save PDF to disk', type: 'main', index: 0 }],
				[{ node: 'Summarize failed pages', type: 'main', index: 0 }],
			],
		},
		'Summarize failed pages': { main: [[{ node: 'Send failure alert', type: 'main', index: 0 }]] },
		'Save PDF to disk': { main: [[{ node: 'Email archived PDF', type: 'main', index: 0 }]] },
	},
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
