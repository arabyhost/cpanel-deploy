import { createHash } from 'crypto';
import { NodeOperationError, type IDataObject, type IExecuteFunctions } from 'n8n-workflow';
import { call, clean, list } from './api';
import type { Resource } from './fields';

/** At most this many names go into one check. */
const NAMES_PER_CHECK = 50;

const one = (res: IDataObject): IDataObject => (res.data ?? {}) as IDataObject;

/** The ten fields of a purchase most workflows need, flat. */
function simplePurchase(placed: IDataObject): IDataObject {
	const order = (placed.order ?? {}) as IDataObject;
	const domain = (placed.domain ?? {}) as IDataObject;
	return {
		order_id: order.id,
		action: order.action,
		domain: order.domain,
		years: order.years,
		status: order.status,
		charged: order.charged,
		currency: order.currency,
		balance: placed.balance,
		expires_at: domain.expires_at ?? null,
		warnings: placed.warnings ?? [],
	};
}

/** The ten fields of an order most workflows need. */
function simpleOrder(order: IDataObject): IDataObject {
	return {
		id: order.id,
		action: order.action,
		domain: order.domain,
		years: order.years,
		status: order.status,
		charged: order.charged,
		paid: order.paid,
		currency: order.currency,
		error: order.error,
		created_at: order.created_at,
	};
}

/**
 * The same purchase inside one execution always carries the same ID, so "Retry On Fail" or a dropped connection
 * never buys twice. It is made of what is bought and where, not of the item's place, which a loop starts again.
 */
function ownRequestId(ctx: IExecuteFunctions, operation: string, domain: string): string {
	const execution = ctx.getExecutionId() || String(Date.now());
	const parts = [ctx.getWorkflow().id ?? '', execution, ctx.getNode().id ?? '', operation, domain.toLowerCase()];
	return 'n8n-' + createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 40);
}

export async function run(
	ctx: IExecuteFunctions,
	resource: Resource,
	operation: string,
	itemIndex: number,
): Promise<IDataObject | IDataObject[]> {
	const p = (name: string, fallback?: unknown) => ctx.getNodeParameter(name, itemIndex, fallback);
	const text = (name: string) => String(p(name)).trim();
	const picked = (name: string) =>
		String(ctx.getNodeParameter(name, itemIndex, '', { extractValue: true })).trim();
	const limit = () => (p('returnAll', false) ? Infinity : Number(p('limit', 50)));
	const at = (domain: string, rest = '') => `/domains/${encodeURIComponent(domain.toLowerCase())}${rest}`;

	const owner = (extra: IDataObject): IDataObject => ({
		name: text('ownerName'),
		email: text('ownerEmail'),
		phone_cc: text('ownerPhoneCode'),
		phone: text('ownerPhone'),
		address: text('ownerAddress'),
		city: text('ownerCity'),
		zip: text('ownerZip'),
		country: text('ownerCountry').toUpperCase(),
		...(extra.emailVerified ? { email_verified: true } : {}),
	});

	const buy = async (url: string, domain: string, body: IDataObject, extra: IDataObject) => {
		const requestId = String(extra.requestId ?? '').trim() || ownRequestId(ctx, operation, domain);
		const placed = one(
			await call(ctx, 'POST', url, {
				body: { ...clean(body), request_id: requestId },
				itemIndex,
				purchase: true,
			}),
		);
		return p('simplify', true) ? simplePurchase(placed) : placed;
	};

	if (resource === 'account') {
		return one(await call(ctx, 'GET', '/account', { itemIndex }));
	}

	if (resource === 'price') {
		const filters = p('filters', {}) as IDataObject;
		const tld = String(filters.tld ?? '')
			.split(/[\s,]+/)
			.map((t) => t.replace(/^\./, '').toLowerCase())
			.filter(Boolean)
			.join(',');
		const prices = one(await call(ctx, 'GET', '/prices', { qs: { tld }, itemIndex }));
		const rows = ((prices.tlds as IDataObject[] | undefined) ?? []).map((row) => ({
			...row,
			currency: prices.currency,
		}));
		return rows.slice(0, limit());
	}

	if (resource === 'order') {
		if (operation === 'get') {
			const order = one(await call(ctx, 'GET', `/orders/${encodeURIComponent(picked('order'))}`, { itemIndex }));
			return p('simplify', true) ? simpleOrder(order) : order;
		}
		if (operation === 'getAll') {
			const filters = p('filters', {}) as IDataObject;
			const orders = await list(ctx, '/orders', { domain: filters.domain }, limit(), itemIndex);
			return p('simplify', true) ? orders.map(simpleOrder) : orders;
		}
	}

	if (resource === 'dnsRecord') {
		const domain = picked('domain');
		if (operation === 'getAll') {
			const state = one(await call(ctx, 'GET', at(domain, '/dns'), { itemIndex }));
			if (state.active === false) {
				const servers = ((state.nameservers as string[] | undefined) ?? []).join(', ');
				throw new NodeOperationError(ctx.getNode(), `${domain} does not use ArabyHost's DNS`, {
					itemIndex,
					description: `Its records are kept at its own nameservers${servers ? `: ${servers}` : ''}.`,
				});
			}
			return ((state.records as IDataObject[] | undefined) ?? []).map((record) => ({ domain, ...record }));
		}
		if (operation === 'create') {
			const type = text('type');
			const added = one(
				await call(ctx, 'POST', at(domain, '/dns/records'), {
					body: {
						type,
						host: text('host') || '@',
						value: text('value'),
						...(type === 'MX' ? { priority: Number(p('priority', 10)) } : {}),
					},
					itemIndex,
				}),
			);
			return { domain, ...(added.record as IDataObject) };
		}
		if (operation === 'delete') {
			await call(ctx, 'DELETE', at(domain, `/dns/records/${encodeURIComponent(picked('record'))}`), { itemIndex });
			return { deleted: true };
		}
	}

	if (resource === 'domain') {
		const extra = p('additionalFields', {}) as IDataObject;
		switch (operation) {
			case 'check': {
				const names = [...new Set(text('domains').toLowerCase().split(/[\s,;]+/).filter(Boolean))];
				if (names.length === 0 || names.length > NAMES_PER_CHECK) {
					throw new NodeOperationError(
						ctx.getNode(),
						names.length ? `${names.length} names are too many for one check` : "The 'Domains' field is empty",
						{ itemIndex, description: `Enter from 1 to ${NAMES_PER_CHECK} names, e.g. example.com, example.net` },
					);
				}
				const res = await call(ctx, 'POST', '/domains/check', { body: { domains: names }, itemIndex });
				return (res.data as IDataObject[] | undefined) ?? [];
			}
			case 'get': {
				const options = p('options', {}) as IDataObject;
				const qs = options.refresh ? { refresh: 1 } : {};
				return one(await call(ctx, 'GET', at(picked('domain')), { qs, itemIndex }));
			}
			case 'getAll': {
				const filters = p('filters', {}) as IDataObject;
				return list(ctx, '/domains', { status: filters.status }, limit(), itemIndex);
			}
			case 'getOwner': {
				const res = one(await call(ctx, 'GET', at(picked('domain'), '/contact'), { itemIndex }));
				return { domain: res.domain, ...(res.contact as IDataObject) };
			}
			case 'getTransferCode':
				return one(await call(ctx, 'GET', at(picked('domain'), '/auth-code'), { itemIndex }));
			case 'lock':
				return one(await call(ctx, 'POST', at(picked('domain'), '/lock'), { itemIndex }));
			case 'updateNameservers':
				return one(
					await call(ctx, 'PUT', at(picked('domain'), '/nameservers'), {
						body: { nameservers: servers(p('nameservers', [])) },
						itemIndex,
					}),
				);
			case 'updateOwner':
				return one(
					await call(ctx, 'PUT', at(picked('domain'), '/contact'), {
						body: { contact: owner(extra) },
						itemIndex,
					}),
				);
			case 'updatePrivacy':
				return one(
					await call(ctx, 'PUT', at(picked('domain'), '/privacy'), {
						body: { enabled: Boolean(p('privacy')) },
						itemIndex,
					}),
				);
			case 'register': {
				const domain = text('newDomain').toLowerCase();
				return buy(
					'/domains',
					domain,
					{
						domain,
						years: Number(p('years', 1)),
						contact: owner(extra),
						nameservers: servers(extra.nameservers),
						privacy: extra.privacy,
					},
					extra,
				);
			}
			case 'transfer': {
				const domain = text('newDomain').toLowerCase();
				return buy(
					'/domains/transfer',
					domain,
					{
						domain,
						auth_code: text('transferCode'),
						contact: owner(extra),
						nameservers: servers(extra.nameservers),
					},
					extra,
				);
			}
			case 'renew': {
				const domain = picked('domain');
				return buy(at(domain, '/renew'), domain, { years: Number(p('years', 1)) }, extra);
			}
		}
	}

	throw new NodeOperationError(ctx.getNode(), `The operation "${operation}" is not known for "${resource}"`, {
		itemIndex,
	});
}

/** The nameservers as the person wrote them: one in each box, or several in one box. */
function servers(value: unknown): string[] {
	return ([] as unknown[])
		.concat(value ?? [])
		.flatMap((v) => String(v).split(/[\s,]+/))
		.map((v) => v.trim().toLowerCase())
		.filter(Boolean);
}
