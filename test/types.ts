import { ArabyHostDomainToolkit, domainTools } from '../index.js';

const names: string[] = domainTools().map(t => t.name);
new ArabyHostDomainToolkit({ key: 'ahdp_test', allow: ['dns', 'renew'], maxPrice: 20 });
new ArabyHostDomainToolkit({
  key: 'ahdp_test',
  allow: ['register'],
  maxPrice: 20,
  owner: { name: 'Omar Said', email: 'omar@example.org', phone_cc: '+20', phone: '1001234567', address: '12 Tahrir St', city: 'Cairo', zip: '11511', country: 'EG' },
}).getTools();
// @ts-expect-error not a right
new ArabyHostDomainToolkit({ key: 'ahdp_test', allow: ['delete'] });
export { names };
