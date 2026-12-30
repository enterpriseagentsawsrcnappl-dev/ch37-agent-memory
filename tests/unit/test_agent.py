"""Agent decision paths: remember, answer from memory, no memory, and the episodic summary."""

from app.agent import MemoryAgent
from app.llm import OfflineModel, build_model
from app.config import Settings
from app.tools import list_memory


def _agent(backends):
    return MemoryAgent(backends, OfflineModel())


def test_remember_saves_a_redacted_long_term_fact(backends, alice):
    reply = _agent(backends).turn(alice, "remember: my contact is jane@example.com")
    assert reply.answer == "Saved to long-term memory."
    facts = list_memory(backends, alice, "long_term")
    assert [f["content"] for f in facts] == ["my contact is [REDACTED_EMAIL]"]
    assert "write long_term fact (redacted before storage)" in reply.trace


def test_answer_comes_from_recalled_memory(backends, alice):
    agent = _agent(backends)
    agent.turn(alice, "remember: the quarterly budget review is on friday")
    reply = agent.turn(alice, "when is the budget review")
    assert reply.answer.startswith("From your memory (long_term): the quarterly budget review")
    assert reply.memory_ids


def test_agent_answers_without_memory_when_nothing_matches(backends, alice):
    reply = _agent(backends).turn(alice, "what is the weather on mars")
    assert reply.answer == "I have no memory about that yet."
    assert reply.memory_ids == []
    assert "no relevant memory; answered without memory" in reply.trace


def test_every_turn_writes_an_episodic_summary_and_no_raw_transcript(backends, alice):
    _agent(backends).turn(alice, "what is the weather on mars?")
    episodes = list_memory(backends, alice, "episodic")
    assert len(episodes) == 1
    assert episodes[0]["kind"] == "run_summary"
    assert "weather on mars" not in episodes[0]["content"]
    assert list_memory(backends, alice, "short_term") == []


def test_offline_model_summary_is_first_sentence_and_bounded():
    model = OfflineModel()
    assert model.summarize("First point. Second point.") == "First point"
    assert len(model.summarize("x" * 500)) == 200


def test_default_model_provider_is_offline():
    assert build_model(Settings()).name == "offline-rules-v1"
