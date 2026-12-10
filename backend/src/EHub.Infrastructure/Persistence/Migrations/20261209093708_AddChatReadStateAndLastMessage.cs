using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace EHub.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddChatReadStateAndLastMessage : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "last_message_at",
                table: "chat_groups",
                type: "timestamp with time zone",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "last_read_at",
                table: "chat_group_members",
                type: "timestamp with time zone",
                nullable: true);

            // Backfill: groups that already hold messages get the newest message time so they sort
            // and count unread correctly. last_read_at stays NULL; readers fall back to joined_at.
            migrationBuilder.Sql(@"
UPDATE chat_groups g
SET last_message_at = m.last_at
FROM (
    SELECT chat_group_id, MAX(created_at) AS last_at
    FROM chat_messages
    WHERE is_deleted = FALSE
    GROUP BY chat_group_id
) m
WHERE g.id = m.chat_group_id;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "last_message_at",
                table: "chat_groups");

            migrationBuilder.DropColumn(
                name: "last_read_at",
                table: "chat_group_members");
        }
    }
}
