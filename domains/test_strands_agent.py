"""Runs the example's agent against the real public server with a scripted model. One search per run."""
import json
import os

from strands import Agent
from strands.models import Model

import strands_agent as example

LIVE = os.environ.get("LIVE") == "1"


class ScriptedModel(Model):
    def __init__(self, *turns):
        self.turns, self.seen, self.offered = list(turns), [], []

    def update_config(self, **_):
        pass

    def get_config(self):
        return {}

    def structured_output(self, *_, **__):
        raise NotImplementedError

    async def stream(self, messages, tool_specs=None, system_prompt=None, **_):
        self.seen.append(json.loads(json.dumps(messages, default=str)))
        self.offered = [spec["name"] for spec in tool_specs or []]
        turn = self.turns.pop(0)
        yield {"messageStart": {"role": "assistant"}}
        if isinstance(turn, str):
            yield {"contentBlockStart": {"start": {}}}
            yield {"contentBlockDelta": {"delta": {"text": turn}}}
        else:
            name, arguments = next(iter(turn.items()))
            yield {"contentBlockStart": {"start": {"toolUse": {"name": name, "toolUseId": "call_1"}}}}
            yield {"contentBlockDelta": {"delta": {"toolUse": {"input": json.dumps(arguments)}}}}
        yield {"contentBlockStop": {}}
        yield {"messageStop": {"stopReason": "end_turn" if isinstance(turn, str) else "tool_use"}}


turns = ([{"search_domain": {"name": "nile-books.com", "country": "EG"}}] if LIVE else []) + ["Done."]
model = ScriptedModel(*turns)
agent = Agent(model=model, tools=[example.domains], system_prompt=example.agent.system_prompt, callback_handler=None)
result = agent("Is nile-books.com free, and what is it a year?")

print("tools offered to the model:", model.offered)
assert sorted(model.offered) == ["domain_prices", "search_domain"]
if LIVE:
    told = model.seen[-1][-1]["content"][0]["toolResult"]
    print(json.dumps(told, indent=1, ensure_ascii=False)[:6000])
    assert told["status"] == "success"
    text = json.dumps(told, ensure_ascii=False)
    assert "nile-books.com" in text and "EGP" in text
assert result.stop_reason == "end_turn"
print("ok")
