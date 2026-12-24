import {
	NodeApiError,
	type IDataObject,
	type IExecuteFunctions,
	type IHttpRequestMethods,
	type ILoadOptionsFunctions,
	type IPollFunctions,
	type JsonObject,
} from 'n8n-workflow';

export const BASE_URL = 'https://panel.arabyhost.com/api/partner/v1';
export const CREDENTIAL = 'arabyHostDomainApi';

export type Context = IExecuteFunctions | ILoadOptionsFunctions | IPollFunctions;

/** A purchase may take a minute while the registry answers; every other call is quick. */
const PURCHASE_TIMEOUT = 90_000;
const TIMEOUT = 30_000;
const PURCHASE_TRIES = 3;

export interface Parts {
	qs?: IDataObject;
	body?: IDataObject;
	itemIndex?: number;
	/** Registering, renewing or transferring: carries a request_id, so the same call can be sent again safely. */
	purchase?: boolean;
}

interface Answer {
	status: number;
	body: IDataObject;
}

/** Leaves out what the person left empty, so the API uses its own default for it. */
export function clean(values: IDataObject): IDataObject {
	const kept: IDataObject = {};
	for (const [key, value] of Object.entries(values)) {
		if (value === undefined || value === null || value === '') continue;
		if (Array.isArray(value) && value.length === 0) continue;
		kept[key] = value;
	}
	return kept;
}

async function send(
	ctx: Context,
	method: IHttpRequestMethods,
	url: string,
	parts: Parts,
): Promise<Answer> {
	const res = (await ctx.helpers.httpRequestWithAuthentication.call(ctx, CREDENTIAL, {
		method,
		baseURL: BASE_URL,
		url,
		qs: parts.qs ? clean(parts.qs) : undefined,
		body: parts.body,
		json: true,
		timeout: parts.purchase ? PURCHASE_TIMEOUT : TIMEOUT,
		headers: { Accept: 'application/json' },
		ignoreHttpStatusErrors: true,
		returnFullResponse: true,
	})) as { statusCode?: number; body?: unknown } | undefined;
	const body = res?.body;
	return {
		status: Number(res?.statusCode) || 0,
		body: body && typeof body === 'object' ? (body as IDataObject) : {},
	};
}

/** One call to the domain API. A refusal stops the node with ArabyHost's own code and message. */
export async function call(
	ctx: Context,
	method: IHttpRequestMethods,
	url: string,
	parts: Parts = {},
): Promise<IDataObject> {
	const itemIndex = parts.itemIndex ?? 0;
	const tries = parts.purchase ? PURCHASE_TRIES : 1;
	let answer: Answer | undefined;
	for (let n = 1; answer === undefined; n++) {
		try {
			answer = await send(ctx, method, url, parts);
		} catch (error) {
			// No answer came back. A purchase is sent again with the same request_id, which never buys twice.
			if (n >= tries) {
				throw new NodeApiError(ctx.getNode(), error as JsonObject, {
					itemIndex,
					description: parts.purchase
						? 'The connection dropped before ArabyHost answered. The purchase may have gone through: look at "Get Many" orders before you buy again.'
						: 'ArabyHost could not be reached. Run the node again in a minute.',
				});
			}
		}
	}
	if (answer.status >= 200 && answer.status < 300) return answer.body;

	const error = (answer.body.error ?? {}) as IDataObject;
	const code = String(error.code ?? `http_${answer.status}`);
	const message = String(error.message ?? 'ArabyHost refused the request');
	throw new NodeApiError(ctx.getNode(), { ...error, message } as JsonObject, {
		itemIndex,
		httpCode: String(answer.status),
		message: `${code}: ${message}`,
		description: howToSolve(code, answer.status, error),
	});
}

/** Every page of a list, or as many entries as were asked for. */
export async function list(
	ctx: Context,
	url: string,
	qs: IDataObject,
	limit: number = Infinity,
	itemIndex = 0,
): Promise<IDataObject[]> {
	const all: IDataObject[] = [];
	const perPage = Math.min(100, limit);
	for (let page = 1; ; page++) {
		const res = await call(ctx, 'GET', url, { qs: { ...qs, page, per_page: perPage }, itemIndex });
		all.push(...((res.data as IDataObject[] | undefined) ?? []));
		const last = Number((res.meta as IDataObject | undefined)?.last_page ?? 1);
		if (all.length >= limit) return all.slice(0, limit);
		if (page >= last) return all;
	}
}

/** What to do next, for the codes a person can do something about. */
export function howToSolve(code: string, status: number, error: IDataObject = {}): string {
	const money = (key: string) => `${String(error[key])} ${String(error.currency ?? '')}`.trim();
	switch (code) {
		case 'invalid_key':
			return "Check the key in this node's credential: it may be mistyped or revoked.";
		case 'ip_not_allowed':
			return `The key is held to other addresses${error.ip ? `, and this n8n calls from ${String(error.ip)}` : ''}. Change the key's addresses on the Domain API page of your ArabyHost panel.`;
		case 'insufficient_balance':
			return error.price && error.balance
				? `The order costs ${money('price')} and your balance is ${money('balance')}. Add balance on the Domain API page, then run the node again.`
				: 'Add balance on the Domain API page of your ArabyHost panel, then run the node again.';
		case 'daily_limit':
			return 'The order passes the daily spending limit of your account. Ask for a higher limit with a ticket from your ArabyHost panel.';
		case 'rate_limited':
			return `Wait ${error.retry_after ? `${String(error.retry_after)} seconds` : 'a minute'}, then run the node again.`;
		case 'invalid_request': {
			const wrong = Object.entries((error.fields ?? {}) as IDataObject).map(
				([field, said]) => `${field}: ${String(Array.isArray(said) ? said[0] : said)}`,
			);
			return wrong.length ? wrong.join(' ') : 'Check the fields named in the message above.';
		}
		case 'invalid_years':
			return `This extension takes from ${String(error.min_years ?? 1)} to ${String(error.max_years ?? 10)} years.`;
		case 'dns_not_active':
			return 'The name uses its own nameservers, so its records are kept there and not at ArabyHost.';
		case 'request_id_reused':
			return 'That Request ID belongs to another purchase. Use a new one, such as the number of your invoice.';
		case 'order_failed':
			return 'The order with that Request ID failed and its charge was given back. Use a new Request ID to try again.';
		case 'invalid_dns':
			return `Check the ${String(error.field ?? 'record')}${error.reason ? `: ${String(error.reason)}` : ''}.`;
		case 'registrar_refused':
			return `${error.reason ? `The registry says: ${String(error.reason)}. ` : ''}Nothing was charged.`;
		case 'domain_not_found':
		case 'order_not_found':
		case 'record_not_found':
			return 'It must belong to the account of this key. "Get Many" lists what the account has.';
	}
	if (status === 429) return 'Wait a minute, then run the node again.';
	if (status >= 500 || status === 0)
		return 'ArabyHost could not answer right now. Run the node again in a few minutes. Any charge was given back.';
	return 'Every code is explained at https://arabyhost.com/en/domain-reseller/docs/';
}
