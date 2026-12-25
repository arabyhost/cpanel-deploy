import { createAgent, humanInTheLoopMiddleware } from 'langchain';
import { MemorySaver, Command } from '@langchain/langgraph';
import { ChatOllama } from '@langchain/ollama';
import { ArabyHostDomainToolkit } from '@arabyhost/langchain';

const domains = new ArabyHostDomainToolkit({
  key: 'ahdp_test_lchitl',
  allow: ['register'],
  maxPrice: 20,
  owner: { name: 'Omar Said', email: 'omar@example.org', phone_cc: '+20', phone: '1001234567', address: '12 Tahrir St', city: 'Cairo', zip: '11511', country: 'EG' },
});
const agent = createAgent({
  model: new ChatOllama({ model: process.env.MODEL, temperature: 0 }),
  tools: domains.getTools(),
  middleware: [humanInTheLoopMiddleware({ interruptOn: { register_domain: { allowedDecisions: ['approve', 'reject'] } } })],
  checkpointer: new MemorySaver(),
});
const config = { configurable: { thread_id: 'order-1' } };
const paused = await agent.invoke({ messages: [{ role: 'user', content: 'Buy nile-books.com for one year.' }] }, config);
console.log('PAUSED', JSON.stringify(paused.__interrupt__));
const done = await agent.invoke(new Command({ resume: { decisions: [{ type: 'approve' }] } }), config);
for (const m of done.messages.slice(1)) console.log(m.getType(), String(m.content).slice(0, 300), JSON.stringify(m.tool_calls ?? ''));
