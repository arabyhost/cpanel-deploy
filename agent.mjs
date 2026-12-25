import { createAgent } from 'langchain';
import { ChatOllama } from '@langchain/ollama';
import { ArabyHostDomainToolkit } from '@arabyhost/langchain';
const model = new ChatOllama({ model: process.env.MODEL, temperature: 0 });
const kit = new ArabyHostDomainToolkit({ key: 'ahdp_test_lcagent', allow: ['dns', 'register'], maxPrice: 20,
  owner: { name: 'Omar Said', email: 'omar@example.org', phone_cc: '+20', phone: '1001234567', address: '12 Tahrir St', city: 'Cairo', zip: '11511', country: 'EG' } });
const agent = createAgent({ model, tools: kit.getTools() });
for (const q of ['When does iana.org expire, and who is its registrar?', 'Is nile-books.com free, and what does it cost?', 'Which of my domains has already expired?', 'Point shop.example.net to 203.0.113.10', 'Buy nile-books.com for 3 years.', 'ما أسماء خوادم الدومين iana.org؟']) {
  const t = Date.now();
  const { messages } = await agent.invoke({ messages: [{ role: 'user', content: q }] });
  console.log('Q:', q, `(${Math.round((Date.now() - t) / 1000)} s)`);
  for (const m of messages.slice(1)) {
    if (m.tool_calls?.length) console.log('   calls', JSON.stringify(m.tool_calls.map(c => [c.name, c.args])));
    else console.log('   ' + m.getType() + ':', String(m.content).slice(0, 420).replace(/\n/g, ' '));
  }
}
