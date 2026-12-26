"""The example with a small open model. One live search at most."""
import json
import strands_agent as example
from strands import Agent
from strands.hooks import BeforeToolCallEvent
from strands.models.ollama import OllamaModel

calls = []
def one(event):
    calls.append(event.tool_use)
    if len(calls) > 1:
        event.cancel_tool = "One search is enough for this test. Answer from what you have."

agent = Agent(model=OllamaModel(host="http://localhost:11434", model_id="qwen2.5:7b", temperature=0.1),
              tools=[example.domains], system_prompt=example.agent.system_prompt, callback_handler=None)
agent.hooks.add_callback(BeforeToolCallEvent, one)
result = agent("I am opening a bookshop in Cairo. Is nile-books.com free, and what is it a year?")
for m in agent.messages:
    print(m["role"], json.dumps(m["content"], ensure_ascii=False)[:1500])
print("calls:", json.dumps(calls, default=str))
print("ANSWER:", result)
