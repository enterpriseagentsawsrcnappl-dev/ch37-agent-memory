"""Adapter branches run against fakes: no AWS credentials, no Docker, no network."""

from datetime import datetime, timezone

import boto3
import pytest

from app import store
from app.config import Settings
from app.llm import BedrockModel, build_model
from app.store import DynamoTier, PostgresPolicies, PostgresTier, S3Archive

NOW = datetime(2026, 12, 30, 9, 0, tzinfo=timezone.utc)


def _item(item_id="i1", expires=True):
    return {"id": item_id, "tenant_id": "tenant-a", "user_id": "alice", "tier": "long_term", "kind": "fact",
            "content": "budget note", "provenance": {"source": "form"}, "created_at": NOW,
            "expires_at": NOW.replace(day=31) if expires else None}


class FakeTable:
    def __init__(self):
        self.rows = {}

    def put_item(self, Item):
        self.rows[(Item["pk"], Item["sk"])] = dict(Item)

    def get_item(self, Key):
        row = self.rows.get((Key["pk"], Key["sk"]))
        return {"Item": row} if row else {}

    def query(self, KeyConditionExpression):
        return {"Items": list(self.rows.values())}

    def delete_item(self, Key):
        self.rows.pop((Key["pk"], Key["sk"]), None)


class FakeDynamoResource:
    def __init__(self, table):
        self._table = table

    def Table(self, name):
        return self._table


class FakeS3:
    def __init__(self):
        self.objects = {}
        self.deleted = []

    def put_object(self, **kw):
        self.objects[kw["Key"]] = kw

    def delete_object(self, Bucket, Key):
        self.objects.pop(Key, None)

    def list_objects_v2(self, Bucket, Prefix):
        return {"Contents": [{"Key": k} for k in self.objects if k.startswith(Prefix)]}

    def delete_objects(self, Bucket, Delete):
        for obj in Delete["Objects"]:
            self.objects.pop(obj["Key"], None)
            self.deleted.append(obj["Key"])


def test_dynamo_tier_round_trip_uses_pk_sk_and_ttl(monkeypatch):
    table = FakeTable()
    monkeypatch.setattr(boto3, "resource", lambda *a, **k: FakeDynamoResource(table))
    tier = DynamoTier("memory", "long_term", region="us-east-1", timeout=2, attempts=2, kms_key_id="alias/x")
    tier.put(_item())
    key, row = next(iter(table.rows.items()))
    assert key == ("tenant-a#alice", "long_term#i1")
    assert row["ttl"] == int(NOW.replace(day=31).timestamp())
    got = tier.get("tenant-a", "alice", "i1")
    assert got["created_at"] == NOW and got["tenant_id"] == "tenant-a"
    assert tier.get("tenant-a", "alice", "missing") is None
    assert [r["id"] for r in tier.scan("tenant-a", "alice")] == ["i1"]
    assert tier.delete("tenant-a", "alice", "i1") is True
    assert tier.delete_user("tenant-a", "alice") == 0
    assert tier.delete_expired(NOW) == 0


def test_dynamo_tier_item_without_expiry_has_no_ttl(monkeypatch):
    table = FakeTable()
    monkeypatch.setattr(boto3, "resource", lambda *a, **k: FakeDynamoResource(table))
    tier = DynamoTier("memory", "long_term", region="us-east-1", timeout=2, attempts=2)
    tier.put(_item(expires=False))
    assert "ttl" not in next(iter(table.rows.values()))


def test_dynamo_delete_user_removes_each_row(monkeypatch):
    table = FakeTable()
    monkeypatch.setattr(boto3, "resource", lambda *a, **k: FakeDynamoResource(table))
    tier = DynamoTier("memory", "long_term", region="us-east-1", timeout=2, attempts=2)
    tier.put(_item("i1"))
    tier.put(_item("i2"))
    assert tier.delete_user("tenant-a", "alice") == 2
    assert table.rows == {}


def test_s3_archive_puts_encrypted_object_and_deletes_by_user(monkeypatch):
    s3 = FakeS3()
    monkeypatch.setattr(boto3, "client", lambda *a, **k: s3)
    archive = S3Archive("bucket", region="us-east-1", timeout=2, attempts=2, kms_key_id="alias/x")
    archive.put(_item("e1"))
    obj = s3.objects["tenant-a/alice/e1.json"]
    assert obj["ServerSideEncryption"] == "aws:kms" and obj["SSEKMSKeyId"] == "alias/x"
    archive.delete("tenant-a", "alice", "e1")  # absent after delete
    archive.put(_item("e2"))
    assert archive.delete_user("tenant-a", "alice") == 1
    assert s3.deleted == ["tenant-a/alice/e2.json"]


def test_s3_archive_without_kms_uses_aes256(monkeypatch):
    s3 = FakeS3()
    monkeypatch.setattr(boto3, "client", lambda *a, **k: s3)
    archive = S3Archive("bucket", region="us-east-1", timeout=2, attempts=2, kms_key_id=None)
    archive.put(_item("e3", expires=False))
    assert s3.objects["tenant-a/alice/e3.json"]["ServerSideEncryption"] == "AES256"


class FakeResult:
    def __init__(self, rows=None, rowcount=1):
        self._rows = rows or []
        self.rowcount = rowcount

    def fetchone(self):
        return self._rows[0] if self._rows else None

    def fetchall(self):
        return self._rows


class FakeConn:
    def __init__(self, rows=None, rowcount=1):
        self.sql = []
        self.rows = rows
        self.rowcount = rowcount

    def execute(self, sql, params=()):
        self.sql.append((sql, params))
        return FakeResult(self.rows, self.rowcount)


def _pg_item():
    return {**_item(), "created_at": NOW, "expires_at": None}


def test_postgres_tier_issues_scoped_statements():
    conn = FakeConn(rows=[{"id": "i1"}])
    tier = PostgresTier(conn, "long_term")
    tier.put(_pg_item())
    assert "INSERT INTO memory_long_term" in conn.sql[-1][0]
    assert tier.get("tenant-a", "alice", "i1") == {"id": "i1", "tier": "long_term"}
    assert tier.scan("tenant-a", "alice") == [{"id": "i1", "tier": "long_term"}]
    assert "tenant_id = %s AND user_id = %s" in conn.sql[-1][0]
    assert tier.delete("tenant-a", "alice", "i1") is True
    assert tier.delete_user("tenant-a", "alice") == 1
    assert tier.delete_expired(NOW) == 1


def test_postgres_rows_carry_their_tier_so_recall_can_read_them():
    # Regression: recall reads item["tier"]; a row from memory_* has no tier column.
    conn = FakeConn(rows=[{"id": "i9", "content": "budget note", "kind": "fact"}])
    rows = PostgresTier(conn, "short_term").scan("tenant-a", "alice")
    assert rows[0]["tier"] == "short_term"


def test_postgres_tier_rejects_unknown_tier():
    with pytest.raises(ValueError):
        PostgresTier(FakeConn(), "gossip")


def test_postgres_policies_get_and_set():
    conn = FakeConn(rows=[{"days": 30}])
    policies = PostgresPolicies(conn)
    assert policies.get("tenant-a", "long_term") == 30
    policies.set("tenant-a", "long_term", 30)
    assert "ON CONFLICT (tenant_id, tier)" in conn.sql[-1][0]
    empty = PostgresPolicies(FakeConn(rows=[]))
    assert empty.get("tenant-a", "long_term") is None


def test_build_backends_uses_postgres_and_aws_when_configured(monkeypatch):
    conn = FakeConn(rows=[])
    monkeypatch.setattr(store, "connect_postgres", lambda url: conn)
    monkeypatch.setattr(boto3, "resource", lambda *a, **k: FakeDynamoResource(FakeTable()))
    monkeypatch.setattr(boto3, "client", lambda *a, **k: FakeS3())
    settings = Settings(database_url="postgresql://x", dynamodb_table="memory", episodic_archive_bucket="bkt")
    tiers, archive, policies = store.build_backends_from_settings(settings)
    assert isinstance(tiers["long_term"], DynamoTier)
    assert isinstance(archive, S3Archive)
    assert isinstance(policies, PostgresPolicies)


def test_build_backends_defaults_to_memory():
    tiers, archive, policies = store.build_backends_from_settings(Settings())
    assert set(tiers) == {"short_term", "long_term", "episodic"} and archive is None
    assert policies.get("tenant-a", "long_term") is None


class FakeBedrock:
    def __init__(self, text):
        self.text = text
        self.calls = []

    def converse(self, **kw):
        self.calls.append(kw)
        return {"output": {"message": {"content": [{"text": self.text}]}}}


def test_bedrock_model_summarises_with_bounded_output(monkeypatch):
    client = FakeBedrock(" A short summary. " + "x" * 300)
    monkeypatch.setattr(boto3, "client", lambda *a, **k: client)
    model = build_model(Settings(model_provider="bedrock"))
    assert isinstance(model, BedrockModel)
    out = model.summarize("some outcome")
    assert len(out) == 200 and out.startswith("A short summary.")
    assert client.calls[0]["inferenceConfig"]["maxTokens"] == 80
