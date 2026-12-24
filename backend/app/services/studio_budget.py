"""Creator reservations. Keep the classroom allocation separate from public credits.

The dedicated allocation must exclude other API usage. All active services and
workers must share the same roster and funding. No automatic funding or rollover.
"""

from datetime import datetime, timezone
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import case, func, select, text

from app.core.config import get_settings
from app.core.render_credits import effective_render_credit_balance
from app.core.security import is_admin_or_above
from app.models.models import ApiUsageLog, User

MONTHLY_CREDITS = 800
DESIGN = "student_design"
IMAGE = "student_image"
PUBLIC_DESIGN = "public_design"
LOCK = 23_140_785_570_749


CREDIT_UNITS = 50_000  # tenths of a USD microdollar


def can_dispatch(remaining: int, max_input: int, max_output: int, tool_allowance: int = 0) -> bool:
    """Budget all text, image, reasoning, search-content and cache-write tokens.

    The caller supplies upper bounds including tool output and a separate fee
    allowance for the tools themselves. No rounding until the single settlement.
    """
    bounds = (remaining, max_input, max_output, tool_allowance)
    return all(type(n) is int and n >= 0 for n in bounds) and (
        max_input <= 272_000 and max_input * 100 + max_output * 400 + tool_allowance <= remaining
    )


def enrolled(user):
    cohort = get_settings().studio_pilot_users
    return bool(cohort and user.id in cohort and user.role not in ("admin", "cofounder"))


def public_limit(*, park=False):
    settings = get_settings()
    if settings.classroom_release:
        return 0
    park_cap = getattr(settings, "studio_park_monthly_credits", None)
    if park and park_cap is not None:
        return park_cap
    return getattr(settings, "studio_public_monthly_credits", 0)


def architecture_limit():
    settings = get_settings()
    return 0 if settings.classroom_release else settings.astra_building_monthly_credits


async def public_budget(db, user, at=None, *, architecture=False, park=False):
    """Account balance already includes all holds. Never reset it on a read."""
    at = at or datetime.now(timezone.utc)
    start, end = month_window(at)
    log = ApiUsageLog
    # Only the architecture endpoint writes this server-owned field. Count every
    # admin together, across projects. NULL metadata belongs to the ordinary pool.
    scope = log.metadata_["architecture"]
    filters = [scope.is_not(None) if architecture else scope.is_(None)]
    if not architecture and getattr(get_settings(), "studio_park_monthly_credits", None) is not None:
        # The interpreter derives kind from the validated design. Include prior park spend this month.
        kind = log.metadata_["kind"].as_string()
        filters.append(kind == "park" if park else kind.is_distinct_from("park"))
    limit = architecture_limit() if architecture else public_limit(park=park)
    total, overrun = (
        await db.execute(
            select(func.sum(log.credits_used), func.count().filter(log.status == "overrun")).where(
                log.operation == PUBLIC_DESIGN,
                *filters,
                log.created_at >= start,
                log.created_at < end,
            )
        )
    ).one()
    # An account with an unsettled request cannot start a second one in either pool.
    pending = await db.scalar(
        select(func.sum(log.credits_used)).where(
            log.user_id == user.id, log.operation == PUBLIC_DESIGN, log.status.in_(("held", "uncertain"))
        )
    )
    return {
        "available": effective_render_credit_balance(user, at=at),
        "pending": int(pending or 0),
        "resets": end,
        "class_available": 0 if overrun else max(0, limit - int(total or 0)),
        **({"limit": limit, "overrun": bool(overrun)} if architecture else {}),
    }


async def reserve_public(db, user, credits, identifier, metadata):
    """Serialize the monthly cap, then lock the same account row used for images."""
    architecture = "architecture" in metadata
    park = not architecture and metadata.get("kind") == "park"
    limit = architecture_limit() if architecture else public_limit(park=park)
    if not limit or credits <= 0:
        raise HTTPException(403, "Paid creation is not enabled.")
    await db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": LOCK})
    if await db.get(ApiUsageLog, identifier) is not None:
        raise HTTPException(409, "This request was already received. No second request was sent.")
    account = await db.get(User, user.id, with_for_update=True, populate_existing=True)
    if not account or not account.is_active:
        raise HTTPException(403, "Account unavailable.")
    now = datetime.now(timezone.utc)
    if architecture and not is_admin_or_above(account):
        raise HTTPException(403, "Building generation requires an administrator account.")
    state = await public_budget(db, account, now, architecture=architecture, park=park)
    if state["pending"]:
        raise HTTPException(409, "Your previous creation request is still pending.")
    if state["class_available"] < credits:
        if architecture:
            if state["overrun"]:
                raise HTTPException(403, "Building generation is paused for a cost review.")
            raise HTTPException(403, "The monthly building allowance cannot cover this request.")
        if park:
            raise HTTPException(403, "The monthly park allowance cannot cover this request.")
        raise HTTPException(403, "The monthly site limit for AI creation has been reached.")
    if state["available"] < credits:
        raise HTTPException(403, "Insufficient credits for this model.")
    if not is_admin_or_above(account) and (
        account.credits_reset_at is None or (now - account.credits_reset_at).days >= 7
    ):
        account.credits_reset_at = now
    account.render_credits = state["available"] - credits
    row = ApiUsageLog(
        id=identifier,
        provider="openai",
        user_id=account.id,
        operation=PUBLIC_DESIGN,
        status="held",
        credits_used=credits,
        created_at=now,
        metadata_={**metadata, "maximum": credits},
    )
    db.add(row)
    return row


async def finish_design(db, row):
    """Return only unused credits in the same allowance period. Uncertain jobs remain held."""
    if row.operation == PUBLIC_DESIGN and row.status != "uncertain":
        account = await db.get(User, row.user_id, with_for_update=True, populate_existing=True)
        if account and (not account.credits_reset_at or account.credits_reset_at <= row.created_at):
            charged = 0
            if row.status in ("charged", "overrun"):
                # Rejected models count against the site budget only.
                charged = int(row.metadata_.get("studio_student_credits", row.credits_used))
            account.render_credits += row.metadata_["maximum"] - charged
    await db.commit()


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
    spent, held, total, overruns = (
        await db.execute(
            select(
                func.sum(
                    case(
                        (
                            (log.user_id == user.id) & (log.status != "refunded_pending"),
                            log.credits_used,
                        ),
                        else_=0,
                    )
                ),
                func.sum(
                    case(
                        (
                            (log.user_id == user.id) & (log.status.in_(("held", "uncertain"))),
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
    # If a provider outcome is uncertain, hold it for reconciliation. Never retry automatically.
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
            "Your last suggestion is still pending. Check with your instructor before trying again.",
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
