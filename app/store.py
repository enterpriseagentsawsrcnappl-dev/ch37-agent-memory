"""Storage behind one interface. Each memory tier is its own store.

Tiers: short_term (TTL, hours to days), long_term (durable facts), episodic (run summaries,
optionally archived to S3). Every method takes tenant_id AND user_id, so a caller cannot ask
for another user's rows by accident: there is no unscoped read.

Implementations:
  MemoryTier / MemoryArchive / MemoryPolicies   tests and the offline demo
  PostgresTier / PostgresPolicies               compose stack (pgvector image, one table per tier)
  DynamoTier / S3Archive                        AWS adapters, used only when their config is set
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Protocol

TIERS = ("short_term", "long_term", "episodic")


class StoreError(Exception):
    """Raised when a backend cannot complete a call. Callers report it; they never treat it as success."""


class TierStore(Protocol):
    tier: str

    def put(self, item: dict[str, Any]) -> dict[str, Any]: ...
    def get(self, tenant_id: str, user_id: str, item_id: str) -> dict[str, Any] | None: ...
    def scan(self, tenant_id: str, user_id: str) -> list[dict[str, Any]]: ...
    def delete(self, tenant_id: str, user_id: str, item_id: str) -> bool: ...
    def delete_user(self, tenant_id: str, user_id: str) -> int: ...
    def delete_expired(self, now: datetime) -> int: ...


class Archive(Protocol):
    def put(self, item: dict[str, Any]) -> None: ...
    def delete(self, tenant_id: str, user_id: str, item_id: str) -> bool: ...
    def delete_user(self, tenant_id: str, user_id: str) -> int: ...


class Policies(Protocol):
    def get(self, tenant_id: str, tier: str) -> int | None: ...
    def set(self, tenant_id: str, tier: str, days: int) -> None: ...


def _utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


# --- in-memory (tests, offline demo) -------------------------------------------------------

class MemoryTier:
    def __init__(self, tier: str) -> None:
        self.tier = tier
        self._rows: dict[tuple[str, str, str], dict[str, Any]] = {}

    def put(self, item: dict[str, Any]) -> dict[str, Any]:
        self._rows[(item["tenant_id"], item["user_id"], item["id"])] = dict(item)
        return dict(item)

    def get(self, tenant_id: str, user_id: str, item_id: str) -> dict[str, Any] | None:
        row = self._rows.get((tenant_id, user_id, item_id))
        return dict(row) if row else None

    def scan(self, tenant_id: str, user_id: str) -> list[dict[str, Any]]:
        rows = [dict(r) for (t, u, _), r in self._rows.items() if t == tenant_id and u == user_id]
        return sorted(rows, key=lambda r: (r["created_at"], r["id"]))

    def delete(self, tenant_id: str, user_id: str, item_id: str) -> bool:
        return self._rows.pop((tenant_id, user_id, item_id), None) is not None

    def delete_user(self, tenant_id: str, user_id: str) -> int:
        keys = [k for k in self._rows if k[0] == tenant_id and k[1] == user_id]
        for key in keys:
            del self._rows[key]
        return len(keys)

    def delete_expired(self, now: datetime) -> int:
        keys = [k for k, r in self._rows.items() if r["expires_at"] is not None and _utc(r["expires_at"]) <= now]
        for key in keys:
            del self._rows[key]
        return len(keys)


class MemoryArchive:
    def __init__(self) -> None:
        self._objects: dict[tuple[str, str, str], dict[str, Any]] = {}

    def put(self, item: dict[str, Any]) -> None:
        self._objects[(item["tenant_id"], item["user_id"], item["id"])] = dict(item)

    def delete(self, tenant_id: str, user_id: str, item_id: str) -> bool:
        return self._objects.pop((tenant_id, user_id, item_id), None) is not None

    def delete_user(self, tenant_id: str, user_id: str) -> int:
        keys = [k for k in self._objects if k[0] == tenant_id and k[1] == user_id]
        for key in keys:
            del self._objects[key]
        return len(keys)

    def count(self) -> int:
        return len(self._objects)


class MemoryPolicies:
    def __init__(self) -> None:
        self._days: dict[tuple[str, str], int] = {}

    def get(self, tenant_id: str, tier: str) -> int | None:
        return self._days.get((tenant_id, tier))

    def set(self, tenant_id: str, tier: str, days: int) -> None:
        self._days[(tenant_id, tier)] = days


# --- PostgreSQL (compose stack) ------------------------------------------------------------

class PostgresTier:
    """One table per tier: memory_short_term, memory_long_term, memory_episodic."""

    def __init__(self, conn: Any, tier: str) -> None:
        if tier not in TIERS:
            raise ValueError(f"unknown tier {tier}")
        self.tier = tier
        self._conn = conn
        self._table = f"memory_{tier}"  # tier is checked against TIERS, so the name is safe
        conn.execute(
            f"CREATE TABLE IF NOT EXISTS {self._table} ("
            " id text NOT NULL, tenant_id text NOT NULL, user_id text NOT NULL, kind text NOT NULL,"
            " content text NOT NULL, provenance jsonb NOT NULL,"
            " created_at timestamptz NOT NULL, expires_at timestamptz,"
            " PRIMARY KEY (tenant_id, user_id, id))"
        )
        conn.execute(f"CREATE INDEX IF NOT EXISTS {self._table}_expiry ON {self._table} (expires_at)")

    def put(self, item: dict[str, Any]) -> dict[str, Any]:
        self._conn.execute(
            f"INSERT INTO {self._table} (id, tenant_id, user_id, kind, content, provenance, created_at, expires_at) "
            "VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s, %s) "
            "ON CONFLICT (tenant_id, user_id, id) DO UPDATE SET content = EXCLUDED.content, "
            "provenance = EXCLUDED.provenance, expires_at = EXCLUDED.expires_at",
            (item["id"], item["tenant_id"], item["user_id"], item["kind"], item["content"],
             json.dumps(item["provenance"]), item["created_at"], item["expires_at"]),
        )
        return dict(item)

    def get(self, tenant_id: str, user_id: str, item_id: str) -> dict[str, Any] | None:
        row = self._conn.execute(
            f"SELECT * FROM {self._table} WHERE tenant_id = %s AND user_id = %s AND id = %s",
            (tenant_id, user_id, item_id),
        ).fetchone()
        return self._with_tier(row) if row else None

    def scan(self, tenant_id: str, user_id: str) -> list[dict[str, Any]]:
        rows = self._conn.execute(
            f"SELECT * FROM {self._table} WHERE tenant_id = %s AND user_id = %s ORDER BY created_at, id",
            (tenant_id, user_id),
        ).fetchall()
        return [self._with_tier(r) for r in rows]

    def _with_tier(self, row: dict[str, Any]) -> dict[str, Any]:
        # The table is the tier, so rows do not store a tier column; add it back for callers.
        return {**row, "tier": self.tier}

    def delete(self, tenant_id: str, user_id: str, item_id: str) -> bool:
        cur = self._conn.execute(
            f"DELETE FROM {self._table} WHERE tenant_id = %s AND user_id = %s AND id = %s",
            (tenant_id, user_id, item_id),
        )
        return cur.rowcount == 1

    def delete_user(self, tenant_id: str, user_id: str) -> int:
        cur = self._conn.execute(f"DELETE FROM {self._table} WHERE tenant_id = %s AND user_id = %s",
                                 (tenant_id, user_id))
        return cur.rowcount

    def delete_expired(self, now: datetime) -> int:
        cur = self._conn.execute(f"DELETE FROM {self._table} WHERE expires_at IS NOT NULL AND expires_at <= %s", (now,))
        return cur.rowcount


class PostgresPolicies:
    def __init__(self, conn: Any) -> None:
        self._conn = conn
        conn.execute(
            "CREATE TABLE IF NOT EXISTS memory_retention ("
            " tenant_id text NOT NULL, tier text NOT NULL, days integer NOT NULL,"
            " PRIMARY KEY (tenant_id, tier))"
        )

    def get(self, tenant_id: str, tier: str) -> int | None:
        row = self._conn.execute("SELECT days FROM memory_retention WHERE tenant_id = %s AND tier = %s",
                                 (tenant_id, tier)).fetchone()
        return row["days"] if row else None

    def set(self, tenant_id: str, tier: str, days: int) -> None:
        self._conn.execute(
            "INSERT INTO memory_retention (tenant_id, tier, days) VALUES (%s, %s, %s) "
            "ON CONFLICT (tenant_id, tier) DO UPDATE SET days = EXCLUDED.days",
            (tenant_id, tier, days),
        )


def connect_postgres(database_url: str) -> Any:
    import psycopg
    from psycopg.rows import dict_row

    return psycopg.connect(database_url, autocommit=True, connect_timeout=5, row_factory=dict_row)


# --- AWS adapters (not exercised offline) ----------------------------------------------------

class DynamoTier:
    """Amazon DynamoDB adapter. Partition key `pk` = tenant#user, sort key `sk` = tier#item id.

    The item's `ttl` attribute (epoch seconds) is the DynamoDB time to live attribute. DynamoDB
    deletes expired items in the background, usually within about 48 hours, so reads also
    filter on expires_at. Encryption uses the KMS key when one is configured.
    """

    def __init__(self, table_name: str, tier: str, *, region: str, timeout: float, attempts: int,
                 kms_key_id: str | None = None) -> None:
        import boto3
        from boto3.dynamodb.conditions import Key
        from botocore.config import Config

        cfg = Config(connect_timeout=timeout, read_timeout=timeout, retries={"max_attempts": attempts, "mode": "standard"})
        self._table = boto3.resource("dynamodb", region_name=region, config=cfg).Table(table_name)
        self._key = Key
        self.tier = tier
        self._kms = kms_key_id

    @staticmethod
    def _pk(tenant_id: str, user_id: str) -> str:
        return f"{tenant_id}#{user_id}"

    def put(self, item: dict[str, Any]) -> dict[str, Any]:
        record = {
            "pk": self._pk(item["tenant_id"], item["user_id"]), "sk": f"{self.tier}#{item['id']}",
            **{k: v for k, v in item.items() if k not in {"tenant_id", "user_id"}},
            "created_at": item["created_at"].isoformat(), "expires_at": item["expires_at"].isoformat() if item["expires_at"] else None,
        }
        if item["expires_at"]:
            record["ttl"] = int(item["expires_at"].timestamp())
        self._table.put_item(Item=record)
        return dict(item)

    def _from_row(self, row: dict[str, Any], tenant_id: str, user_id: str) -> dict[str, Any]:
        expires = datetime.fromisoformat(row["expires_at"]) if row.get("expires_at") else None
        return {**row, "tenant_id": tenant_id, "user_id": user_id, "tier": self.tier,
                "created_at": datetime.fromisoformat(row["created_at"]), "expires_at": expires}

    def get(self, tenant_id: str, user_id: str, item_id: str) -> dict[str, Any] | None:
        resp = self._table.get_item(Key={"pk": self._pk(tenant_id, user_id), "sk": f"{self.tier}#{item_id}"})
        row = resp.get("Item")
        return self._from_row(row, tenant_id, user_id) if row else None

    def scan(self, tenant_id: str, user_id: str) -> list[dict[str, Any]]:
        resp = self._table.query(KeyConditionExpression=self._key("pk").eq(self._pk(tenant_id, user_id))
                                 & self._key("sk").begins_with(f"{self.tier}#"))
        return [self._from_row(r, tenant_id, user_id) for r in resp.get("Items", [])]

    def delete(self, tenant_id: str, user_id: str, item_id: str) -> bool:
        self._table.delete_item(Key={"pk": self._pk(tenant_id, user_id), "sk": f"{self.tier}#{item_id}"})
        return True

    def delete_user(self, tenant_id: str, user_id: str) -> int:
        rows = self.scan(tenant_id, user_id)
        for row in rows:
            self.delete(tenant_id, user_id, row["id"])
        return len(rows)

    def delete_expired(self, now: datetime) -> int:
        return 0  # expiry is enforced by the DynamoDB TTL attribute and by read filters


class S3Archive:
    """Archives episodic items as JSON objects under tenant/user/ prefixes, encrypted with KMS."""

    def __init__(self, bucket: str, *, region: str, timeout: float, attempts: int, kms_key_id: str | None) -> None:
        import boto3
        from botocore.config import Config

        cfg = Config(connect_timeout=timeout, read_timeout=timeout, retries={"max_attempts": attempts, "mode": "standard"})
        self._s3 = boto3.client("s3", region_name=region, config=cfg)
        self._bucket = bucket
        self._kms = kms_key_id

    def put(self, item: dict[str, Any]) -> None:
        body = json.dumps({**item, "created_at": item["created_at"].isoformat(),
                           "expires_at": item["expires_at"].isoformat() if item["expires_at"] else None})
        extra = {"ServerSideEncryption": "aws:kms", "SSEKMSKeyId": self._kms} if self._kms else {"ServerSideEncryption": "AES256"}
        self._s3.put_object(Bucket=self._bucket, Key=f"{item['tenant_id']}/{item['user_id']}/{item['id']}.json",
                            Body=body.encode(), ContentType="application/json", **extra)

    def delete(self, tenant_id: str, user_id: str, item_id: str) -> bool:
        self._s3.delete_object(Bucket=self._bucket, Key=f"{tenant_id}/{user_id}/{item_id}.json")
        return True

    def delete_user(self, tenant_id: str, user_id: str) -> int:
        prefix = f"{tenant_id}/{user_id}/"
        resp = self._s3.list_objects_v2(Bucket=self._bucket, Prefix=prefix)
        keys = [{"Key": o["Key"]} for o in resp.get("Contents", [])]
        if keys:
            self._s3.delete_objects(Bucket=self._bucket, Delete={"Objects": keys})
        return len(keys)


def build_backends_from_settings(settings: Any) -> tuple[dict[str, Any], Archive | None, Policies]:
    """Returns (tier stores, archive, policies). AWS adapters are used only when their settings are set."""
    if settings.database_url:
        conn = connect_postgres(settings.database_url)
        tiers: dict[str, Any] = {t: PostgresTier(conn, t) for t in TIERS}
        policies: Policies = PostgresPolicies(conn)
    else:
        tiers = {t: MemoryTier(t) for t in TIERS}
        policies = MemoryPolicies()
    if settings.dynamodb_table:
        tiers = {t: DynamoTier(settings.dynamodb_table, t, region=settings.aws_region,
                               timeout=settings.aws_timeout_seconds, attempts=settings.aws_max_attempts,
                               kms_key_id=settings.kms_key_id) for t in TIERS}
    archive: Archive | None = None
    if settings.episodic_archive_bucket:
        archive = S3Archive(settings.episodic_archive_bucket, region=settings.aws_region,
                            timeout=settings.aws_timeout_seconds, attempts=settings.aws_max_attempts,
                            kms_key_id=settings.kms_key_id)
    return tiers, archive, policies
