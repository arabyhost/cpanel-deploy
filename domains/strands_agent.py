"""Find and price a domain from a Strands agent, with ArabyHost's public MCP server.

    pip install "strands-agents<2"
    python strands_agent.py
"""
from strands import Agent
from strands.tools.mcp import MCPClient

domains = MCPClient(
    url="https://panel.arabyhost.com/mcp/domains",
    tool_filters={"allowed": ["search_domain", "domain_prices"]},
)

agent = Agent(
    tools=[domains],
    system_prompt=(
        "You help people choose a domain name. "
        "Never call a name free unless search_domain said so in this chat. "
        "Prices depend on the buyer's country: ask when you do not know it. "
        "Give the order link, and say that the person pays there."
    ),
)

if __name__ == "__main__":
    agent("I am opening a bookshop in Cairo. Is nile-books.com free, and what is it a year?")
