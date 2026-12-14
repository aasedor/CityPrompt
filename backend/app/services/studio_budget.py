"""Opt-in classroom credit pilot. One centrally funded UTC month at a time.

The dedicated allocation must exclude other API usage. All active services and
workers must share the same roster and funding. No automatic funding or rollover.
"""

from datetime import datetime, timedelta, timezone
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import case, func, select, text, update

from app.core.config import get_settings
from app.models.models import ApiUsageLog

MONTHLY_CREDITS = 800
DESIGN = "student_design"
IMAGE = "student_image"
LOCK = 23_140_785_570_749
# A suggestion request ends within a few minutes (75 s per provider call, at most
# two calls). A hold older than this belongs to a request that failed uncertainly
# or was cut off by a restart. It no longer blocks the student or counts against
# their allowance; it stays in the class total, since the provider may have billed.
STALE_HOLD = timedelta(minutes=15)


async def release_stale_holds(db, user, at):
    await db.execute(
        update(ApiUsageLog)
        .where(
            ApiUsageLog.user_id == user.id,
            ApiUsageLog.operation == DESIGN,
            ApiUsageLog.status.in_(("held", "uncertain")),
            ApiUsageLog.created_at < at - STALE_HOLD,
        )
        .values(status="refunded_pending")
        .execution_options(synchronize_session=False)
    )


def enrolled(user):
    cohort = get_settings().studio_pilot_users
    return bool(cohort and user.id in cohort and user.role not in ("admin", "cofounder"))


def month_window(at):
    start = at.astimezone(timezone.utc).replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return start, start.replace(year=start.year + (start.month == 12), month=start.month % 12 + 1)


def funds(at):
    settings = get_settings()
    if settings.studio_funded_month != at.strftime("%Y-%m"):
        return 0
    return settings.studio_funded_credits


async def budget(db, user, at=None):
    at = at or datetime.now(timezone.utc)
    start, end = month_window(at)
    log = ApiUsageLog
    # Matches release_stale_holds, so the balance shown is right before the next request.
    stale = (log.operation == DESIGN) & log.status.in_(("held", "uncertain")) & (log.created_at < at - STALE_HOLD)
    spent, held, total, overruns = (
        await db.execute(
            select(
                func.sum(
                    case(
                        (
                            (log.user_id == user.id) & (log.status != "refunded_pending") & ~stale,
                            log.credits_used,
                        ),
                        else_=0,
                    )
                ),
                func.sum(
                    case(
                        (
                            (log.user_id == user.id) & (log.status.in_(("held", "uncertain"))) & ~stale,
                            log.credits_used,
                        ),
                        else_=0,
                    )
                ),
                func.sum(log.credits_used),
                func.count().filter(log.status == "overrun"),
            ).where(
                log.operation.in_((DESIGN, IMAGE)),
                log.created_at >= start,
                log.created_at < end,
            )
        )
    ).one()
    return {
        "available": max(0, MONTHLY_CREDITS - int(spent or 0)),
        "pending": int(held or 0),
        "resets": end,
        # Stop new reservations until a higher than quoted bill is reviewed.
        "class_available": 0 if overruns else max(0, funds(at) - int(total or 0)),
    }


def check(state, credits):
    if credits <= 0:
        raise HTTPException(503, "This option has no verified price.")
    if state["available"] < credits:
        raise HTTPException(
            403,
            "This request exceeds your remaining monthly credits. Manual editing stays free.",
        )
    if state["class_available"] < credits:
        raise HTTPException(
            403,
            "Class funding is unavailable for this request. Manual editing stays free.",
        )


async def reserve(db, user, operation, credits, identifier: UUID, metadata: dict):
    """Share a short PostgreSQL transaction between creator and image reservations."""
    if not enrolled(user):
        raise HTTPException(403, "This account is not enrolled in the studio pilot.")
    await db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": LOCK})
    at = datetime.now(timezone.utc)
    if await db.get(ApiUsageLog, identifier) is not None:
        raise HTTPException(409, "This request was already received. No second request was sent.")
    # If a provider outcome is uncertain, hold it briefly. Never retry automatically.
    await release_stale_holds(db, user, at)
    if operation == DESIGN and await db.scalar(
        select(ApiUsageLog.id)
        .where(
            ApiUsageLog.user_id == user.id,
            ApiUsageLog.operation == DESIGN,
            ApiUsageLog.status.in_(("held", "uncertain")),
        )
        .limit(1)
    ):
        raise HTTPException(
            409,
            "Your last suggestion is still being checked. Try again in about 15 minutes. Manual editing stays free.",
        )
    check(await budget(db, user, at), credits)
    row = ApiUsageLog(
        id=identifier,
        provider="openai",
        user_id=user.id,
        operation=operation,
        status="held" if operation == DESIGN else "charged",
        credits_used=credits,
        created_at=at,
        metadata_={**metadata, "maximum": credits},
    )
    db.add(row)
    return row


async def refund_image(db, reservation, unknown):
    # The creator ledger uses the image audit ID. It survives an enrollment change.
    if not isinstance(getattr(reservation, "id", None), UUID):
        return False
    row = await db.get(ApiUsageLog, reservation.id, with_for_update=True)
    if not row or row.operation != IMAGE:
        return False
    row.status = "refunded_pending" if unknown else "released"
    if not unknown:
        row.credits_used = 0
    return True
