import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class ArabyHostDomainApi implements ICredentialType {
	name = 'arabyHostDomainApi';

	displayName = 'ArabyHost Domain API';

	icon: Icon = { light: 'file:../icons/arabyhost.svg', dark: 'file:../icons/arabyhost.dark.svg' };

	documentationUrl = 'https://arabyhost.com/en/domain-reseller/docs/';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'ahdp_…',
			description: 'The key from «Domain API» in your ArabyHost panel. It is shown once, when you create it.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://panel.arabyhost.com/api/partner/v1',
			url: '/account',
			method: 'GET',
		},
	};
}
