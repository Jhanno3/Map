"""ProviderCache: hashed, namespaced keys; batched writes are one commit on the database cache."""

import pytest
from django.core.cache import cache
from django.core.management import call_command
from django.test import override_settings

from trips.adapters.cache import ProviderCache

DB_CACHE = {
    "default": {
        "BACKEND": "django.core.cache.backends.db.DatabaseCache",
        "LOCATION": "test_provider_cache",
    }
}


def test_values_round_trip_under_their_own_prefix() -> None:
    weather, geo = ProviderCache("wx", 60), ProviderCache("geo", 60)
    weather.set("Dallas, TX", [1, 2])
    weather.set_many({"a": 1, "b": 2})

    assert weather.get("Dallas, TX") == [1, 2]
    assert weather.get_many(["a", "b", "missing"]) == {"a": 1, "b": 2}
    assert geo.get("Dallas, TX") is None


@pytest.mark.django_db(transaction=True)
def test_batched_writes_work_on_the_database_cache() -> None:
    with override_settings(CACHES=DB_CACHE):
        call_command("createcachetable", verbosity=0)
        weather = ProviderCache("wx", 60)
        weather.set_many({f"cell{i}": i for i in range(50)})
        assert weather.get_many(["cell0", "cell49"]) == {"cell0": 0, "cell49": 49}
        cache.clear()
