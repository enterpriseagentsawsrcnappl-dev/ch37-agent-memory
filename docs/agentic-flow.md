# Agentic flow: one agent turn

The agent is a plain function-calling loop. There is no approval gate, so there is no LangGraph graph. It never stores raw conversation text: the episodic record is a short summary of the outcome.

```mermaid
stateDiagram-v2
  state "Recall scoped memory" as Recall
  state "Remember fact (long_term, redacted)" as Remember
  state "Answer from recalled memory" as Answer
  state "Answer without memory" as NoMemory
  state "Write episodic summary" as Episode
  [*] --> Recall : POST /v1/agent/turns
  Recall --> Remember : message starts with remember:
  Recall --> Answer : recalled items within budget
  Recall --> NoMemory : nothing relevant
  Remember --> Episode
  Answer --> Episode
  NoMemory --> Episode
  Episode --> [*]
```
