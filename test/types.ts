import { generateText, type ToolSet } from 'ai';
import { arabyHostTools, domainTools } from '../index.js';

const open: ToolSet = domainTools();
const all: ToolSet = arabyHostTools({
  key: 'ahdp_test', allow: ['dns', 'register'], maxPrice: 20,
  owner: { name: 'Omar Said', email: 'omar@example.org', phone_cc: '+20', phone: '1001234567', address: '12 Tahrir St', city: 'Cairo', zip: '11511', country: 'EG' },
});
// @ts-expect-error "buy" is not a permission
arabyHostTools({ key: 'ahdp_test', allow: ['buy'] });

export async function run() {
  const { toolResults } = await generateText({ model: 'openai/gpt-5-mini', prompt: 'When does iana.org expire?', tools: domainTools() });
  for (const result of toolResults) {
    if (!result.dynamic && result.toolName === 'domainExpiry' && 'days_left' in result.output) console.log(result.output.days_left);
  }
  return { open, all };
}
