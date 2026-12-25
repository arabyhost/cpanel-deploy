import { generateText, isStepCount } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { arabyHostTools, domainTools } from '@arabyhost/ai-sdk';
const model = createOpenAICompatible({ name: 'local', baseURL: 'http://127.0.0.1:11434/v1' })(process.env.MODEL);
const tools = arabyHostTools({ key: 'ahdp_test_aiagent', allow: ['dns', 'register'], maxPrice: 20,
  owner: { name: 'Omar Said', email: 'omar@example.org', phone_cc: '+20', phone: '1001234567', address: '12 Tahrir St', city: 'Cairo', zip: '11511', country: 'EG' } });
const show = (q, r, t) => {
  console.log('Q:', q, `(${Math.round((Date.now() - t) / 1000)} s)`);
  for (const s of r.steps) { for (const c of s.toolCalls) console.log('   call', c.toolName, JSON.stringify(c.input)); for (const o of s.toolResults) console.log('   got', JSON.stringify(o.output).slice(0, 300)); }
  console.log('   says:', r.text.slice(0, 400).replace(/\n/g, ' '));
};
{ const prompt = 'When does iana.org expire, and who is its registrar?'; const t = Date.now(); show(prompt, await generateText({ model, temperature: 0, prompt, tools: domainTools(), stopWhen: isStepCount(4) }), t); }
for (const prompt of ['Is nile-books.com free, and what does it cost?', 'Which of my domains has already expired?', 'Point shop.example.net to 203.0.113.10', 'Buy nile-books.com for 3 years.', 'ما أسماء خوادم الدومين iana.org؟']) {
  const t = Date.now(); show(prompt, await generateText({ model, temperature: 0, prompt, tools, stopWhen: isStepCount(5) }), t);
}
const toolApproval = { registerDomain: 'user-approval', renewDomain: 'user-approval' };
const messages = [{ role: 'user', content: 'Buy nile-books.com for one year.' }];
const paused = await generateText({ model, temperature: 0, messages, tools, toolApproval, stopWhen: isStepCount(5) });
const asks = paused.content.filter(p => p.type === 'tool-approval-request');
console.log('PAUSED', JSON.stringify(asks.map(a => [a.toolCall.toolName, a.toolCall.input])));
messages.push(...paused.responseMessages, { role: 'tool', content: asks.map(a => ({ type: 'tool-approval-response', approvalId: a.approvalId, approved: true })) });
const done = await generateText({ model, temperature: 0, messages, tools, toolApproval, stopWhen: isStepCount(5) });
console.log('AFTER YES', JSON.stringify(done.responseMessages).slice(0, 500), '|', done.text.slice(0, 200));
