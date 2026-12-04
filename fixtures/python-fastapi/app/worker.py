import os

from celery import Celery

celery_app = Celery(
    "inventory",
    broker=os.getenv("REDIS_URL"),
    backend=os.getenv("REDIS_URL"),
)


@celery_app.task
def recount_stock(sku: str) -> str:
    # The real job compares warehouse counts with the database.
    return f"recounted {sku}"
