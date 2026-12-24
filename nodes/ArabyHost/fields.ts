import type { INodeProperties, INodePropertyOptions } from 'n8n-workflow';

export type Resource = 'account' | 'dnsRecord' | 'domain' | 'order' | 'price';

export const show = (resource: Resource, operation?: string | string[]) => ({
	show: {
		resource: [resource],
		...(operation ? { operation: ([] as string[]).concat(operation) } : {}),
	},
});

/** Letters, digits and hyphens, with at least one dot. The API itself decides what can be registered. */
const DOMAIN = '^(?!-)[A-Za-z0-9-]+(\\.[A-Za-z0-9-]+)+$';

const domainPicker = (
	resource: Resource,
	operation: string[],
	description: string,
): INodeProperties => ({
	displayName: 'Domain',
	name: 'domain',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description,
	displayOptions: show(resource, operation),
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			placeholder: 'Select a domain...',
			typeOptions: { searchListMethod: 'searchDomains', searchable: true },
		},
		{
			displayName: 'By Name',
			name: 'name',
			type: 'string',
			placeholder: 'e.g. example.com',
			validation: [
				{
					type: 'regex',
					properties: { regex: DOMAIN, errorMessage: 'Not a domain name, such as example.com' },
				},
			],
		},
	],
});

const returnAll = (resource: Resource): INodeProperties[] => [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: show(resource, 'getAll'),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: [resource], operation: ['getAll'], returnAll: [false] } },
	},
];

const simplify = (resource: Resource, operation: string[]): INodeProperties => ({
	displayName: 'Simplify',
	name: 'simplify',
	type: 'boolean',
	default: true,
	description: 'Whether to return a simplified version of the response instead of the raw data',
	displayOptions: show(resource, operation),
});

/** The eight details of the owner, all required by the registries. */
const owner = (operation: string[]): INodeProperties[] => {
	const field = (
		displayName: string,
		name: string,
		placeholder: string,
		description?: string,
	): INodeProperties => ({
		displayName,
		name,
		type: 'string',
		required: true,
		default: '',
		placeholder,
		...(description ? { description } : {}),
		displayOptions: show('domain', operation),
	});
	return [
		field('Owner Name', 'ownerName', 'e.g. Nathan Smith', 'The person or company that owns the domain: your customer, not you'),
		field('Owner Email', 'ownerEmail', 'e.g. nathan@example.com', 'An address the owner really opens. The registries require it to be confirmed.'),
		field('Phone Country Code', 'ownerPhoneCode', 'e.g. +20'),
		field('Phone Number', 'ownerPhone', 'e.g. 1001234567', 'Without the country code'),
		field('Address', 'ownerAddress', 'e.g. 12 Tahrir St', 'Street and building'),
		field('City', 'ownerCity', 'e.g. Cairo'),
		field('Postal Code', 'ownerZip', 'e.g. 11511', 'Use 00000 where there is none'),
		field('Country Code', 'ownerCountry', 'e.g. EG', 'The two letters of the country'),
	];
};

const emailVerified: INodeProperties = {
	displayName: 'Email Verified',
	name: 'emailVerified',
	type: 'boolean',
	default: false,
	description:
		'Whether your own system has already confirmed the email with a link or a code. Otherwise ArabyHost emails the owner a link.',
};

const nameservers: INodeProperties = {
	displayName: 'Nameservers',
	name: 'nameservers',
	type: 'string',
	typeOptions: { multipleValues: true, multipleValueButtonText: 'Add Nameserver' },
	default: [],
	placeholder: 'e.g. ns1.example.com',
	description: 'From 2 to 13, for this domain only. Leave empty to use the default of your account.',
};

const requestId: INodeProperties = {
	displayName: 'Request ID',
	name: 'requestId',
	type: 'string',
	default: '',
	placeholder: 'e.g. invoice-10452',
	description:
		'Your own ID for this purchase, such as an invoice number. The same ID never buys twice. Leave empty to use one made from this execution.',
};

const years = (operation: string): INodeProperties => ({
	displayName: 'Years',
	name: 'years',
	type: 'number',
	typeOptions: { minValue: 1, maxValue: 10 },
	required: true,
	default: 1,
	description: 'How many years to pay for',
	displayOptions: show('domain', operation),
});

const account: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('account'),
		options: [
			{
				name: 'Get',
				value: 'get',
				action: 'Get account',
				description: 'Retrieve the balance, the spending limit and the default nameservers',
			},
		],
		default: 'get',
	},
];

const dnsRecord: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('dnsRecord'),
		options: [
			{ name: 'Create', value: 'create', action: 'Create DNS record', description: 'Add one record and leave the others as they are' },
			{ name: 'Delete', value: 'delete', action: 'Delete DNS record', description: 'Remove one record and leave the others as they are' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many DNS records', description: 'Retrieve a list of the records of a domain' },
		],
		default: 'getAll',
	},
	domainPicker('dnsRecord', ['create', 'delete', 'getAll'], 'A domain that uses ArabyHost’s DNS and not its own nameservers'),
	{
		displayName: 'Type',
		name: 'type',
		type: 'options',
		required: true,
		options: ['A', 'AAAA', 'CNAME', 'MX', 'TXT'].map((t) => ({ name: t, value: t })),
		default: 'A',
		displayOptions: show('dnsRecord', 'create'),
	},
	{
		displayName: 'Host',
		name: 'host',
		type: 'string',
		required: true,
		default: '@',
		placeholder: 'e.g. www',
		description: 'The part before the domain. Use @ for the domain itself.',
		displayOptions: show('dnsRecord', 'create'),
	},
	{
		displayName: 'Value',
		name: 'value',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. 203.0.113.7',
		description: 'The address, name or text the record holds',
		displayOptions: show('dnsRecord', 'create'),
	},
	{
		displayName: 'Priority',
		name: 'priority',
		type: 'number',
		typeOptions: { minValue: 0, maxValue: 65535 },
		required: true,
		default: 10,
		description: 'The mail server with the lowest number is tried first',
		displayOptions: { show: { resource: ['dnsRecord'], operation: ['create'], type: ['MX'] } },
	},
	{
		displayName: 'Record',
		name: 'record',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		displayOptions: show('dnsRecord', 'delete'),
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				placeholder: 'Select a record...',
				typeOptions: { searchListMethod: 'searchRecords', searchable: true },
			},
			{ displayName: 'By ID', name: 'id', type: 'string', placeholder: 'e.g. 5f0c2a' },
		],
	},
];

const STATUSES: INodePropertyOptions[] = [
	{ name: 'Active', value: 'active' },
	{ name: 'Expired', value: 'expired' },
	{ name: 'Gone', value: 'gone' },
	{ name: 'Registering', value: 'registering' },
	{ name: 'Transfer Pending', value: 'transfer_pending' },
];

const domain: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('domain'),
		options: [
			{ name: 'Check Availability', value: 'check', action: 'Check domain availability', description: 'See whether domains can be registered, and at what price' },
			{ name: 'Get', value: 'get', action: 'Get domain', description: 'Retrieve one domain with its expiry date and nameservers' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many domains', description: 'Retrieve a list of your domains' },
			{ name: 'Get Owner', value: 'getOwner', action: 'Get domain owner', description: 'Retrieve the owner details a domain is registered with' },
			{ name: 'Get Transfer Code', value: 'getTransferCode', action: 'Get domain transfer code', description: 'Retrieve the code for moving a domain to another registrar. This unlocks the domain.' },
			{ name: 'Lock', value: 'lock', action: 'Lock domain', description: 'Lock a domain against transfer' },
			{ name: 'Register', value: 'register', action: 'Register domain', description: 'Buy a domain from your balance' },
			{ name: 'Renew', value: 'renew', action: 'Renew domain', description: 'Add years to a domain from your balance' },
			{ name: 'Transfer In', value: 'transfer', action: 'Transfer domain in', description: 'Move a domain here from another registrar, paid from your balance' },
			{ name: 'Update Nameservers', value: 'updateNameservers', action: 'Update domain nameservers', description: 'Point a domain at other nameservers' },
			{ name: 'Update Owner', value: 'updateOwner', action: 'Update domain owner', description: 'Change the owner details of a domain' },
			{ name: 'Update Privacy', value: 'updatePrivacy', action: 'Update domain privacy', description: 'Turn WHOIS privacy on or off' },
		],
		default: 'check',
	},
	{
		displayName: 'Domains',
		name: 'domains',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. example.com, example.net',
		description: 'Up to 50 names, separated by commas, spaces or new lines. Each comes out as its own item.',
		displayOptions: show('domain', 'check'),
	},
	{
		displayName: 'Domain',
		name: 'newDomain',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'e.g. example.com',
		displayOptions: show('domain', ['register', 'transfer']),
	},
	domainPicker(
		'domain',
		['get', 'getOwner', 'getTransferCode', 'lock', 'renew', 'updateNameservers', 'updateOwner', 'updatePrivacy'],
		'One of the domains in your account',
	),
	{
		displayName: 'Transfer Code',
		name: 'transferCode',
		type: 'string',
		typeOptions: { password: true },
		required: true,
		default: '',
		description: 'The code from the registrar the domain is leaving',
		displayOptions: show('domain', 'transfer'),
	},
	years('register'),
	years('renew'),
	...owner(['register', 'transfer', 'updateOwner']),
	{
		...nameservers,
		required: true,
		description: 'From 2 to 13',
		displayOptions: show('domain', 'updateNameservers'),
	},
	{
		displayName: 'Privacy',
		name: 'privacy',
		type: 'boolean',
		required: true,
		default: true,
		description: 'Whether the owner’s details are hidden in WHOIS',
		displayOptions: show('domain', 'updatePrivacy'),
	},
	simplify('domain', ['register', 'renew', 'transfer']),
	...returnAll('domain'),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show('domain', 'getAll'),
		options: [
			{ displayName: 'Status', name: 'status', type: 'options', options: STATUSES, default: 'active' },
		],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: show('domain', 'get'),
		options: [
			{
				displayName: 'Read From Registry',
				name: 'refresh',
				type: 'boolean',
				default: false,
				description: 'Whether to read the dates and the lock from the registry now instead of the copy ArabyHost keeps',
			},
		],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('domain', 'register'),
		options: [
			emailVerified,
			nameservers,
			{
				displayName: 'Privacy',
				name: 'privacy',
				type: 'boolean',
				default: true,
				description: 'Whether to hide the owner’s details in WHOIS',
			},
			requestId,
		],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('domain', 'transfer'),
		options: [emailVerified, nameservers, requestId],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('domain', 'renew'),
		options: [requestId],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('domain', 'updateOwner'),
		options: [emailVerified],
	},
];

const order: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('order'),
		options: [
			{ name: 'Get', value: 'get', action: 'Get order', description: 'Retrieve one order, for example to follow a pending one' },
			{ name: 'Get Many', value: 'getAll', action: 'Get many orders', description: 'Retrieve a list of your orders, newest first' },
		],
		default: 'getAll',
	},
	{
		displayName: 'Order',
		name: 'order',
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: true,
		displayOptions: show('order', 'get'),
		modes: [
			{
				displayName: 'From List',
				name: 'list',
				type: 'list',
				placeholder: 'Select an order...',
				typeOptions: { searchListMethod: 'searchOrders' },
			},
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. 381',
				validation: [{ type: 'regex', properties: { regex: '^[0-9]+$', errorMessage: 'An order ID is a number' } }],
			},
		],
	},
	simplify('order', ['get', 'getAll']),
	...returnAll('order'),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show('order', 'getAll'),
		options: [
			{ displayName: 'Domain', name: 'domain', type: 'string', default: '', placeholder: 'e.g. example.com' },
		],
	},
];

const price: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: show('price'),
		options: [
			{ name: 'Get Many', value: 'getAll', action: 'Get many prices', description: 'Retrieve what you pay to register, renew and transfer each extension' },
		],
		default: 'getAll',
	},
	...returnAll('price'),
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: show('price', 'getAll'),
		options: [
			{
				displayName: 'Extensions',
				name: 'tld',
				type: 'string',
				default: '',
				placeholder: 'e.g. com, net, org',
				description: 'Only these, separated by commas',
			},
		],
	},
];

export const properties: INodeProperties[] = [
	{
		displayName: 'Resource',
		name: 'resource',
		type: 'options',
		noDataExpression: true,
		options: [
			{ name: 'Account', value: 'account' },
			{ name: 'DNS Record', value: 'dnsRecord' },
			{ name: 'Domain', value: 'domain' },
			{ name: 'Order', value: 'order' },
			{ name: 'Price', value: 'price' },
		],
		default: 'domain',
	},
	...account,
	...dnsRecord,
	...domain,
	...order,
	...price,
];
