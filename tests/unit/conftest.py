import pytest

from app.config import Settings
from app.store import TIERS, MemoryArchive, MemoryPolicies, MemoryTier
from app.tools import Backends, Scope


@pytest.fixture
def settings():
    return Settings(model_provider="offline", recall_budget_chars=600)


@pytest.fixture
def archive():
    return MemoryArchive()


@pytest.fixture
def backends(settings, archive):
    return Backends(tiers={t: MemoryTier(t) for t in TIERS}, archive=archive, policies=MemoryPolicies(),
                    settings=settings)


@pytest.fixture
def alice():
    return Scope("tenant-a", "alice")


@pytest.fixture
def bob():
    return Scope("tenant-a", "bob")
