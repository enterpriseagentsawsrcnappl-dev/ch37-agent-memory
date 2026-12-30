from app.seed import DEMO_SCOPE, OTHER_SCOPE, seed
from app.tools import list_memory


def test_seed_is_idempotent_and_redacted(backends):
    seed(backends)
    seed(backends)
    facts = list_memory(backends, DEMO_SCOPE, "long_term")
    assert len(facts) == 3
    assert all("example.com" not in f["content"] and "ACC-100001" not in f["content"] for f in facts)
    assert len(list_memory(backends, OTHER_SCOPE, "long_term")) == 1
