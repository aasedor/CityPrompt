"""
Celery worker configuration and task definitions.
"""

import logging
import os

from celery import Celery
from celery.signals import celeryd_after_setup

from app.core.config import get_settings

settings = get_settings()

celery_app = Celery(
    "dev_platform",
    broker=settings.redis_url,
    backend=settings.redis_url,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=600,  # 10 minute hard limit
    task_soft_time_limit=300,  # 5 minute soft limit
    worker_prefetch_multiplier=1,
    worker_max_tasks_per_child=50,
    task_default_queue=settings.celery_default_queue,
    task_routes={
        "cityprompt.direct3d.render": {"queue": settings.direct_3d_queue_name},
        "cityprompt.direct3d.maintain": {"queue": settings.direct_3d_queue_name + "-maintenance"},
        **({"process_document": {"queue": "classroom-documents"}} if settings.classroom_release else {}),
    },
    beat_schedule=(
        {"recover-direct3d": {"task": "cityprompt.direct3d.maintain", "schedule": 30.0}}
        if settings.direct_3d_jobs_enabled
        else {}
    ),
)

# Add the opt-in queue to the existing worker without replacing its image/maintenance queues.
if os.getenv("ASTRA_WORKER_BLENDER") == "1":
    celery_app.conf.imports = (*celery_app.conf.imports, "app.architecture.jobs")

    @celeryd_after_setup.connect
    def add_architecture_queue(instance, **kwargs):
        from app.architecture.jobs import QUEUE, probe

        instance.app.amqp.queues.select_add(QUEUE)
        # A failed startup check must leave the other image queues available.
        # Every submission repeats this probe through the actual broker before a hold.
        logger = logging.getLogger(__name__)
        if probe.run():
            logger.warning("Astra Blender isolation check passed on %s", QUEUE)
        else:
            logger.warning("Astra Blender unavailable on %s, admission will recheck", QUEUE)


# Import tasks so they register with Celery
import app.tasks.processing  # noqa: F401, E402
import app.tasks.render_preview  # noqa: F401, E402
import app.tasks.urban_dna  # noqa: F401, E402
import app.tasks.direct_3d  # noqa: F401, E402
