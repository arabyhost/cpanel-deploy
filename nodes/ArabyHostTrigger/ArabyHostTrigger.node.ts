import {
	NodeConnectionTypes,
	type IDataObject,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type IPollFunctions,
} from 'n8n-workflow';
import { call, CREDENTIAL, list } from '../ArabyHost/api';

const DAY = 86_400_000;

/** Whole days from today to a date such as 2027-12-10. */
function daysUntil(date: string, now: number): number {
	const today = Date.parse(new Date(now).toISOString().slice(0, 10));
	return Math.round((Date.parse(date) - today) / DAY);
}

export class ArabyHostTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ArabyHost Trigger',
		name: 'arabyHostTrigger',
		icon: { light: 'file:../../icons/arabyhost.svg', dark: 'file:../../icons/arabyhost.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts the workflow when a domain is about to expire or changes status, or when the balance is low',
		defaults: { name: 'ArabyHost Trigger' },
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: CREDENTIAL, required: true }],
		properties: [
			{
				displayName: 'Trigger On',
				name: 'event',
				type: 'options',
				options: [
					{ name: 'Balance Low', value: 'balanceLow', description: 'When the balance falls below an amount you choose' },
					{ name: 'Domain Expiring Soon', value: 'domainExpiring', description: 'Once for each domain, some days before it expires' },
					{ name: 'Domain Status Changed', value: 'domainStatusChanged', description: 'When a domain becomes active, expires or leaves, or a transfer arrives' },
				],
				default: 'domainExpiring',
			},
			{
				displayName: 'Days Before Expiry',
				name: 'days',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 365 },
				required: true,
				default: 30,
				description: 'How many days before the expiry date the workflow starts',
				displayOptions: { show: { event: ['domainExpiring'] } },
			},
			{
				displayName: 'Amount',
				name: 'amount',
				type: 'number',
				typeOptions: { minValue: 0, numberPrecision: 2 },
				required: true,
				default: 50,
				description: 'In the currency of your account. The workflow starts once, and again only after the balance has been above it.',
				displayOptions: { show: { event: ['balanceLow'] } },
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const event = this.getNodeParameter('event') as string;
		const memory = this.getWorkflowStaticData('node');
		const manual = this.getMode() === 'manual';
		let found: IDataObject[];

		if (event === 'balanceLow') {
			const account = (await call(this, 'GET', '/account')).data as IDataObject;
			const amount = Number(this.getNodeParameter('amount'));
			const low = Number(account.balance) < amount;
			// A test shows the balance whatever it is
			found = manual || (low && memory.low !== true) ? [{ balance: account.balance, currency: account.currency, amount }] : [];
			if (!manual) memory.low = low;
		} else {
			const domains = await list(this, '/domains', {});
			found =
				event === 'domainExpiring'
					? expiring(domains, Number(this.getNodeParameter('days')), memory, manual)
					: changed(domains, memory, manual);
		}
		return found.length ? [this.helpers.returnJsonArray(found)] : null;
	}
}

/** Domains inside the window that were not told about for this same expiry date. */
function expiring(domains: IDataObject[], days: number, memory: IDataObject, manual: boolean): IDataObject[] {
	const told = (memory.told ?? {}) as Record<string, string>;
	const now = Date.now();
	const active = domains
		.filter((d) => d.status === 'active' && d.expires_at)
		.map((d): IDataObject => ({ ...d, days_left: daysUntil(String(d.expires_at), now) }))
		.filter((d) => Number(d.days_left) >= 0)
		.sort((a, b) => Number(a.days_left) - Number(b.days_left));
	// A test shows the domain that expires first, however far that is
	if (manual) return active.slice(0, 1);
	const near = active.filter((d) => Number(d.days_left) <= days);
	const fresh = near.filter((d) => told[String(d.domain)] !== d.expires_at);
	// Only what is near is remembered: a renewed domain leaves the list and is told about again next time
	memory.told = Object.fromEntries(near.map((d) => [String(d.domain), String(d.expires_at)]));
	return fresh;
}

/** Domains whose status differs from the last look. The first look only takes note of them. */
function changed(domains: IDataObject[], memory: IDataObject, manual: boolean): IDataObject[] {
	if (manual) return domains.slice(0, 1).map((d) => ({ ...d, previous_status: null }));
	const before = memory.statuses as Record<string, string> | undefined;
	memory.statuses = Object.fromEntries(domains.map((d) => [String(d.domain), String(d.status)]));
	if (before === undefined) return [];
	return domains
		.filter((d) => before[String(d.domain)] !== d.status)
		.map((d) => ({ ...d, previous_status: before[String(d.domain)] ?? null }));
}
