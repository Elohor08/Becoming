from contextlib import asynccontextmanager

from fastapi import FastAPI
from pymongo import ASCENDING, DESCENDING, AsyncMongoClient
from pymongo.server_api import ServerApi

from app.config import settings

if not settings.MONGODB_URL:
    raise RuntimeError("MONGODB_URL is missing from your .env file")


async def create_indexes(db) -> None:
    await db.users.create_index("email", unique=True)
    # Case-insensitive unique usernames. Accounts created before
    # usernames existed have no username_lower, so they are skipped.
    await db.users.create_index(
        "username_lower",
        unique=True,
        partialFilterExpression={"username_lower": {"$type": "string"}},
    )
    # Emailed links: looked up by hash; MongoDB deletes them once expired.
    await db.auth_tokens.create_index("token_hash", unique=True)
    await db.auth_tokens.create_index([("user_id", ASCENDING), ("purpose", ASCENDING), ("created_at", DESCENDING)])
    await db.auth_tokens.create_index("expires_at", expireAfterSeconds=0)
    await db.profiles.create_index("user_id", unique=True)
    # Visitor tracker (Step 56): read by kind and date; accounts by browser code.
    await db.visits.create_index([("event", ASCENDING), ("created_at", ASCENDING)])
    await db.users.create_index("visitor_id", sparse=True)
    await db.user_settings.create_index("user_id", unique=True)
    await db.journeys.create_index([("owner_id", ASCENDING), ("created_at", DESCENDING)])
    # Today page: habits, their daily ticks, tasks by due date, one journal line a day.
    await db.habits.create_index([("owner_id", ASCENDING), ("created_at", ASCENDING)])
    await db.habit_logs.create_index([("habit_id", ASCENDING), ("date", ASCENDING)], unique=True)
    await db.habit_logs.create_index([("owner_id", ASCENDING), ("date", ASCENDING)])
    await db.tasks.create_index([("owner_id", ASCENDING), ("due_date", ASCENDING)])
    await db.tasks.create_index([("owner_id", ASCENDING), ("done_on", ASCENDING)])
    # Journeys step: goals and milestones by journey, tasks by goal, activity by goal.
    await db.goals.create_index([("owner_id", ASCENDING), ("journey_id", ASCENDING)])
    await db.milestones.create_index([("owner_id", ASCENDING), ("journey_id", ASCENDING)])
    await db.milestones.create_index([("goal_id", ASCENDING), ("order", ASCENDING)])
    await db.tasks.create_index([("goal_id", ASCENDING)])
    await db.identities.create_index([("owner_id", ASCENDING), ("created_at", ASCENDING)])
    await db.vision_boards.create_index([("owner_id", ASCENDING), ("updated_at", DESCENDING)])
    await db.vision_images.create_index([("owner_id", ASCENDING), ("created_at", DESCENDING)])
    await db.uploads.create_index([("owner_id", ASCENDING), ("purpose", ASCENDING)])
    await db.milestones.create_index("evidence_ids")
    await db.journeys.create_index("cover_upload_id", sparse=True)
    await db.journey_drafts.create_index([("owner_id", ASCENDING), ("updated_at", DESCENDING)])
    await db.activity_events.create_index([("owner_id", ASCENDING), ("created_at", DESCENDING)])
    await db.activity_events.create_index([("goal_id", ASCENDING), ("created_at", DESCENDING)])
    await db.journal_entries.create_index([("owner_id", ASCENDING), ("kind", ASCENDING), ("date", ASCENDING)])
    await db.journal_entries.create_index([("owner_id", ASCENDING), ("date", DESCENDING)])
    await db.journal_entries.create_index([("owner_id", ASCENDING), ("tags", ASCENDING)])
    await db.weekly_goals.create_index([("owner_id", ASCENDING), ("week_start", ASCENDING)])
    await db.plan_weeks.create_index([("owner_id", ASCENDING), ("week_start", ASCENDING)], unique=True)
    await db.month_notes.create_index([("owner_id", ASCENDING), ("month", ASCENDING)], unique=True)
    # Community: following, posts, encouragements and saves.
    await db.follows.create_index([("follower_id", ASCENDING), ("followee_id", ASCENDING)], unique=True)
    await db.follows.create_index([("followee_id", ASCENDING), ("created_at", DESCENDING)])
    await db.posts.create_index([("created_at", DESCENDING)])
    await db.posts.create_index([("author_id", ASCENDING), ("created_at", DESCENDING)])
    await db.posts.create_index("image_upload_id", sparse=True)
    await db.posts.create_index("image_upload_ids", sparse=True)
    await db.posts.create_index([("repost_of", 1), ("author_id", 1)], sparse=True)
    await db.reactions.create_index([("post_id", ASCENDING), ("user_id", ASCENDING)], unique=True)
    await db.reactions.create_index("user_id")
    await db.saved_posts.create_index([("user_id", ASCENDING), ("post_id", ASCENDING)], unique=True)
    await db.saved_posts.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
    await db.profiles.create_index("interests")
    # Growth Circles, replies and join requests.
    await db.circles.create_index("name_lower", unique=True)
    await db.circles.create_index("category")
    await db.circles.create_index("topic_keys")
    await db.circles.create_index("owner_id")
    await db.circle_members.create_index([("circle_id", ASCENDING), ("user_id", ASCENDING)], unique=True)
    await db.circle_members.create_index([("user_id", ASCENDING), ("status", ASCENDING)])
    await db.circle_members.create_index([("circle_id", ASCENDING), ("role", ASCENDING)])
    await db.join_requests.create_index([("circle_id", ASCENDING), ("status", ASCENDING), ("created_at", ASCENDING)])
    await db.join_requests.create_index([("user_id", ASCENDING), ("status", ASCENDING)])
    await db.posts.create_index([("circle_id", ASCENDING), ("created_at", DESCENDING)])
    await db.posts.create_index([("circle_id", ASCENDING), ("last_activity_at", DESCENDING)])
    await db.posts.create_index([("circle_id", ASCENDING), ("checkin_week", ASCENDING)])
    await db.comments.create_index([("post_id", ASCENDING), ("created_at", ASCENDING)])
    await db.comments.create_index([("circle_id", ASCENDING), ("created_at", DESCENDING)])
    await db.comments.create_index("author_id")
    await db.comments.create_index("parent_id", sparse=True)
    # Step 10: notifications, blocks, reports and the moderation log.
    await db.notifications.create_index([("user_id", ASCENDING), ("created_at", DESCENDING)])
    await db.notifications.create_index([("user_id", ASCENDING), ("read", ASCENDING)])
    await db.notifications.create_index("post_id", sparse=True)
    await db.blocks.create_index([("blocker_id", ASCENDING), ("blocked_id", ASCENDING)], unique=True)
    await db.blocks.create_index("blocked_id")
    await db.reports.create_index([("circle_id", ASCENDING), ("status", ASCENDING), ("created_at", DESCENDING)])
    await db.reports.create_index([("reporter_id", ASCENDING), ("created_at", DESCENDING)])
    await db.reports.create_index([("target_type", ASCENDING), ("target_id", ASCENDING)])
    await db.moderation_actions.create_index([("circle_id", ASCENDING), ("created_at", DESCENDING)])
    await db.comment_reactions.create_index([("comment_id", ASCENDING), ("user_id", ASCENDING)], unique=True)
    await db.comment_reactions.create_index("user_id")
    await db.journeys.create_index([("visibility", ASCENDING), ("category", ASCENDING)])
    # Step 11: private messages.
    await db.conversations.create_index("key", unique=True)
    await db.conversations.create_index([("created_by", ASCENDING), ("created_at", DESCENDING)])
    await db.conversation_members.create_index([("conversation_id", ASCENDING), ("user_id", ASCENDING)], unique=True)
    await db.conversation_members.create_index([("user_id", ASCENDING), ("last_at", DESCENDING)])
    await db.messages.create_index([("conversation_id", ASCENDING), ("created_at", DESCENDING)])
    await db.messages.create_index([("sender_id", ASCENDING), ("created_at", DESCENDING)])
    await db.messages.create_index("upload_id", sparse=True)
    # Step 12: accountability partners.
    await db.partnerships.create_index([("user_ids", ASCENDING), ("status", ASCENDING)])
    await db.partnerships.create_index([("inviter_id", ASCENDING), ("status", ASCENDING)])
    await db.partner_checkins.create_index([("partnership_id", ASCENDING), ("created_at", DESCENDING)])
    await db.partner_checkins.create_index([("author_id", ASCENDING), ("created_at", DESCENDING)])
    await db.notifications.create_index("partnership_id", sparse=True)
    # Step 13: challenges.
    await db.challenges.create_index("official_key", unique=True, sparse=True)
    await db.challenges.create_index([("circle_id", ASCENDING), ("created_at", DESCENDING)])
    await db.challenges.create_index([("created_by", ASCENDING), ("created_at", DESCENDING)])
    await db.challenge_participants.create_index([("challenge_id", ASCENDING), ("user_id", ASCENDING)], unique=True)
    await db.challenge_participants.create_index("user_id")
    await db.challenge_checkins.create_index([("challenge_id", ASCENDING), ("user_id", ASCENDING), ("day", ASCENDING)], unique=True)
    await db.challenge_checkins.create_index([("challenge_id", ASCENDING), ("shared", ASCENDING), ("created_at", DESCENDING)])
    await db.challenge_checkins.create_index([("challenge_id", ASCENDING), ("date", ASCENDING)])
    await db.challenge_checkins.create_index("upload_id", sparse=True)
    # Step 14: Becoming AI.
    await db.ai_settings.create_index("user_id", unique=True)
    await db.ai_conversations.create_index([("owner_id", ASCENDING), ("updated_at", DESCENDING)])
    await db.ai_messages.create_index([("conversation_id", ASCENDING), ("created_at", ASCENDING)])
    await db.ai_messages.create_index("owner_id")
    await db.ai_saved.create_index([("owner_id", ASCENDING), ("created_at", DESCENDING)])
    await db.ai_usage.create_index([("owner_id", ASCENDING), ("day", ASCENDING)], unique=True)
    # Step 15: Personal Growth Memory.
    await db.ai_memories.create_index([("owner_id", ASCENDING), ("created_at", ASCENDING)])
    await db.ai_memory_forgotten.create_index([("owner_id", ASCENDING), ("kind", ASCENDING)])
    await db.ai_daily.create_index([("owner_id", ASCENDING), ("day", ASCENDING)], unique=True)
    await db.ai_reviews.create_index([("owner_id", ASCENDING), ("kind", ASCENDING), ("start", ASCENDING)], unique=True)
    await db.reminder_log.create_index([("user_id", ASCENDING), ("key", ASCENDING)], unique=True)
    await db.reminder_log.create_index("created_at", expireAfterSeconds=60 * 60 * 24 * 60)
    await db.email_outbox.create_index([("sent_at", ASCENDING), ("send_after", ASCENDING)])
    await db.email_outbox.create_index("created_at", expireAfterSeconds=60 * 60 * 24 * 30)
    # Step 19: engagement (last active, for messages and the admin area later).
    await db.users.create_index("last_active_at")
    # Step 20: 30 Days of Becoming.
    await db.programmes.create_index([("owner_id", ASCENDING), ("round", ASCENDING)], unique=True)
    await db.programmes.create_index("start_date")
    # Step 21: badges and partner nudges.
    await db.badges.create_index([("owner_id", ASCENDING), ("key", ASCENDING)], unique=True)
    await db.partner_nudges.create_index([("partnership_id", ASCENDING), ("from_id", ASCENDING), ("day", ASCENDING)], unique=True)
    await db.partner_nudges.create_index([("to_id", ASCENDING), ("created_at", ASCENDING)])
    # Admin tools (Step 22).
    await db.audit_log.create_index([("at", ASCENDING)])
    await db.audit_log.create_index([("actor_id", ASCENDING), ("at", ASCENDING)])
    await db.audit_log.create_index([("community_id", ASCENDING), ("at", ASCENDING)])
    await db.role_invites.create_index([("user_id", ASCENDING), ("status", ASCENDING)])
    # Campaigns and team messages (Step 24).
    await db.campaigns.create_index([("status", ASCENDING), ("created_at", ASCENDING)])
    await db.campaign_deliveries.create_index([("campaign_id", ASCENDING), ("status", ASCENDING)])
    await db.campaign_deliveries.create_index([("user_id", ASCENDING), ("status", ASCENDING), ("sent_at", ASCENDING)])
    # Step 25: automation results.
    await db.reminder_log.create_index([("automation", ASCENDING), ("created_at", ASCENDING)])
    await db.reports.create_index([("status", ASCENDING), ("circle_id", ASCENDING)])
    await db.reports.create_index([("target_user_id", ASCENDING)])
    await db.admin_codes.create_index("user_id")
    await db.users.create_index("engagement_state")
    await db.users.create_index("last_active_at")
    # Step 32: public milestone share links.
    await db.milestone_shares.create_index("slug", unique=True)
    await db.milestone_shares.create_index("milestone_id")
    # Step 33: push notification devices.
    await db.push_subscriptions.create_index("endpoint", unique=True)
    await db.push_subscriptions.create_index("user_id")


@asynccontextmanager
async def lifespan(app: FastAPI):
    client = AsyncMongoClient(
        settings.MONGODB_URL,
        server_api=ServerApi(
            version="1",
            strict=True,
            deprecation_errors=True,
        ),
    )

    try:
        await client.admin.command("ping")
        app.state.mongodb_client = client
        app.state.db = client[settings.DATABASE_NAME]
        await create_indexes(app.state.db)

        print("Connected to MongoDB successfully!")
        yield

    finally:
        await client.close()
