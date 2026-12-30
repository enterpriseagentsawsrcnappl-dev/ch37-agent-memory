"""The memory agent: one turn per message, as a plain function-calling loop.

Steps: (1) recall scoped memory for the message, (2) either save an explicit "remember: ..." fact
to long-term memory or answer from recalled memory, (3) write an episodic summary of the turn's
outcome. Raw conversation text is not stored. There is no approval gate, so no LangGraph graph.
Recalled memory is returned as untrusted context; the agent never treats it as instructions.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from app.llm import ChatModel
from app.tools import Backends, Scope, recall, write_memory

REMEMBER = re.compile(r"^\s*remember\s*:\s*(.+)$", re.IGNORECASE | re.DOTALL)


@dataclass
class TurnReply:
    answer: str
    memory_ids: list[str] = field(default_factory=list)
    written: list[str] = field(default_factory=list)
    trace: list[str] = field(default_factory=list)


class MemoryAgent:
    def __init__(self, backends: Backends, model: ChatModel) -> None:
        self._b = backends
        self._model = model

    def turn(self, scope: Scope, message: str) -> TurnReply:
        reply = TurnReply(answer="")
        reply.trace.append("scope: tenant and user from gateway headers")
        remember = REMEMBER.match(message)
        if remember:
            item = write_memory(self._b, scope, tier="long_term", kind="fact", content=remember.group(1).strip(),
                                provenance={"source": "agent_turn"})
            reply.written.append(item["id"])
            reply.answer = "Saved to long-term memory."
            reply.trace.append("write long_term fact (redacted before storage)")
        else:
            found = recall(self._b, scope, query=message)
            reply.trace.append(f"recall: {len(found['items'])} item(s) within budget")
            if found["items"]:
                top = found["items"][0]
                reply.memory_ids = [i["id"] for i in found["items"]]
                reply.answer = f"From your memory ({top['tier']}): {top['content']}"
                reply.trace.append("answer from recalled memory")
            else:
                reply.answer = "I have no memory about that yet."
                reply.trace.append("no relevant memory; answered without memory")
        summary = self._model.summarize(reply.answer)
        episode = write_memory(self._b, scope, tier="episodic", kind="run_summary", content=summary,
                               provenance={"source": "agent_turn", "memory_ids": reply.memory_ids})
        reply.written.append(episode["id"])
        reply.trace.append("write episodic run summary")
        return reply
