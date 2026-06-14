-- Guild roles, members, and channel permission overwrites

CREATE TABLE "roles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "guild_id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "color" INTEGER NOT NULL DEFAULT 0,
    "permissions" BIGINT NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL DEFAULT 0,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "guild_members" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "guild_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "nickname" VARCHAR(32),
    "joined_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guild_members_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "guild_member_roles" (
    "member_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,

    CONSTRAINT "guild_member_roles_pkey" PRIMARY KEY ("member_id","role_id")
);

CREATE TABLE "channel_permission_overwrites" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "channel_id" UUID NOT NULL,
    "target_id" UUID NOT NULL,
    "target_type" VARCHAR(16) NOT NULL,
    "allow" BIGINT NOT NULL DEFAULT 0,
    "deny" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "channel_permission_overwrites_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "channels" ADD COLUMN IF NOT EXISTS "topic" VARCHAR(1024);

CREATE UNIQUE INDEX "roles_guild_id_name_key" ON "roles"("guild_id", "name");
CREATE UNIQUE INDEX "guild_members_guild_id_user_id_key" ON "guild_members"("guild_id", "user_id");
CREATE UNIQUE INDEX "channel_permission_overwrites_channel_id_target_id_target_type_key" ON "channel_permission_overwrites"("channel_id", "target_id", "target_type");

ALTER TABLE "roles" ADD CONSTRAINT "roles_guild_id_fkey" FOREIGN KEY ("guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "guild_members" ADD CONSTRAINT "guild_members_guild_id_fkey" FOREIGN KEY ("guild_id") REFERENCES "guilds"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "guild_members" ADD CONSTRAINT "guild_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "guild_member_roles" ADD CONSTRAINT "guild_member_roles_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "guild_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "guild_member_roles" ADD CONSTRAINT "guild_member_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "channel_permission_overwrites" ADD CONSTRAINT "channel_permission_overwrites_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "channels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
