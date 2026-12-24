import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodeListSearchResult,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';
import { call, CREDENTIAL } from './api';
import { properties, type Resource } from './fields';
import { run } from './run';

export class ArabyHost implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'ArabyHost',
		name: 'arabyHost',
		icon: { light: 'file:../../icons/arabyhost.svg', dark: 'file:../../icons/arabyhost.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Search, register, renew and transfer domains, and manage their DNS records and nameservers',
		defaults: { name: 'ArabyHost' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: CREDENTIAL, required: true }],
		properties,
	};

	methods = {
		listSearch: {
			async searchDomains(
				this: ILoadOptionsFunctions,
				filter?: string,
				paginationToken?: string,
			): Promise<INodeListSearchResult> {
				const res = await call(this, 'GET', '/domains', { qs: { page: paginationToken ?? 1, per_page: 100 } });
				const rows = (res.data as IDataObject[] | undefined) ?? [];
				return {
					results: rows
						.map((d) => String(d.domain))
						.filter((name) => !filter || name.includes(filter.trim().toLowerCase()))
						.map((name) => ({ name, value: name })),
					paginationToken: next(res),
				};
			},

			async searchOrders(
				this: ILoadOptionsFunctions,
				_filter?: string,
				paginationToken?: string,
			): Promise<INodeListSearchResult> {
				const res = await call(this, 'GET', '/orders', { qs: { page: paginationToken ?? 1, per_page: 100 } });
				const rows = (res.data as IDataObject[] | undefined) ?? [];
				return {
					results: rows.map((o) => ({
						name: `#${String(o.id)} ${String(o.domain)} (${String(o.action)}, ${String(o.status)})`,
						value: String(o.id),
					})),
					paginationToken: next(res),
				};
			},

			async searchRecords(this: ILoadOptionsFunctions, filter?: string): Promise<INodeListSearchResult> {
				const domain = String(this.getCurrentNodeParameter('domain', { extractValue: true }) ?? '');
				if (!domain) return { results: [] };
				const res = await call(this, 'GET', `/domains/${encodeURIComponent(domain)}/dns`);
				const rows = ((res.data as IDataObject | undefined)?.records as IDataObject[] | undefined) ?? [];
				return {
					results: rows
						.map((r) => ({
							name: `${String(r.type)} ${String(r.host)} → ${String(r.value)}`.slice(0, 120),
							value: String(r.id),
						}))
						.filter((r) => !filter || r.name.toLowerCase().includes(filter.trim().toLowerCase())),
				};
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const out: INodeExecutionData[] = [];
		const resource = this.getNodeParameter('resource', 0) as Resource;
		const operation = this.getNodeParameter('operation', 0) as string;

		for (let i = 0; i < items.length; i++) {
			try {
				const result = await run(this, resource, operation, i);
				for (const json of ([] as IDataObject[]).concat(result)) out.push({ json, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				// The API's refusals are wrapped already: wrapping them again hands back the same error
				if (error instanceof NodeApiError) throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}
		return [out];
	}
}

/** The number of the next page, or nothing after the last one. */
function next(res: IDataObject): string | undefined {
	const meta = (res.meta ?? {}) as IDataObject;
	const page = Number(meta.page ?? 1);
	return page < Number(meta.last_page ?? 1) ? String(page + 1) : undefined;
}
