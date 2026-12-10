using EHub.Application.Features.Chat;
using EHub.Application.Features.Chat.GetChatMembers;
using EHub.Application.Features.Chat.GetChatMessages;
using EHub.Domain.Enums;
using EHub.Shared.Errors;
using FluentAssertions;

namespace EHub.ApplicationTests.Features.Chat;

public sealed class ChatMessagesAndMembersTests
{
    private static readonly DateTime T0 = new(2026, 12, 1, 8, 0, 0, DateTimeKind.Utc);

    private static async Task<(EHub.Infrastructure.Persistence.AppDbContext Db, EHub.Domain.Entities.ChatGroup Group,
        EHub.Domain.Entities.User Me, EHub.Domain.Entities.User Other)> SeedAsync()
    {
        var db = ChatTestData.NewContext();
        var klass = await ChatTestData.AddClassAsync(db, "EXE101");
        var group = await ChatTestData.AddGroupAsync(db, klass, "Team");
        var (me, _) = await ChatTestData.AddStudentMemberAsync(db, group, "Me", T0);
        var other = await ChatTestData.AddUserAsync(db, "Other");
        return (db, group, me, other);
    }

    private static GetChatMessagesQueryHandler Messages(EHub.Infrastructure.Persistence.AppDbContext db) =>
        new(db, new ChatReadAccessHandler(db));

    [Fact]
    public async Task Messages_ReturnNewestPageOldestFirst_AndPageBackwardsWithBefore()
    {
        var (db, group, me, other) = await SeedAsync();
        await using var _ = db;
        for (var i = 1; i <= 7; i++)
            await ChatTestData.AddMessageAsync(db, group, other, $"m{i}", T0.AddMinutes(i));
        var handler = Messages(db);

        var first = await handler.HandleAsync(group.Id, me.Id, ChatTestData.StudentRoles, null, 3);
        first.Value!.Items.Select(item => item.Text).Should().Equal("m5", "m6", "m7");
        first.Value.HasMore.Should().BeTrue();

        var older = await handler.HandleAsync(
            group.Id, me.Id, ChatTestData.StudentRoles, first.Value.Items[0].CreatedAt, 3);
        older.Value!.Items.Select(item => item.Text).Should().Equal("m2", "m3", "m4");
        older.Value.HasMore.Should().BeTrue();

        var oldest = await handler.HandleAsync(
            group.Id, me.Id, ChatTestData.StudentRoles, older.Value.Items[0].CreatedAt, 3);
        oldest.Value!.Items.Select(item => item.Text).Should().Equal("m1");
        oldest.Value.HasMore.Should().BeFalse();
    }

    [Theory]
    [InlineData(0)]
    [InlineData(101)]
    [InlineData(-5)]
    public async Task Messages_RejectOutOfRangeLimit(int limit)
    {
        var (db, group, me, _) = await SeedAsync();
        await using var __ = db;

        var result = await Messages(db).HandleAsync(group.Id, me.Id, ChatTestData.StudentRoles, null, limit);

        result.IsFailure.Should().BeTrue();
        result.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
    }

    [Fact]
    public async Task Messages_ForbiddenForNonMember_AndUnknownGroup()
    {
        var (db, group, _, other) = await SeedAsync();
        await using var __ = db;
        await ChatTestData.AddMessageAsync(db, group, other, "private", T0.AddMinutes(1));

        var outsider = await ChatTestData.AddUserAsync(db, "Outsider");
        var forNonMember = await Messages(db).HandleAsync(group.Id, outsider.Id, ChatTestData.StudentRoles, null, null);
        var forUnknown = await Messages(db).HandleAsync(Guid.NewGuid(), outsider.Id, ChatTestData.AdminRoles, null, null);

        forNonMember.Error.Code.Should().Be(ErrorCodes.ClassAccessDenied);
        // Admin may read any existing group, but a group that does not exist is still not readable.
        forUnknown.Error.Code.Should().Be(ErrorCodes.ClassAccessDenied);
    }

    [Fact]
    public async Task Messages_RevokedKeepsSlotButHidesContent_AndMalformedJsonIsIgnored()
    {
        var (db, group, me, other) = await SeedAsync();
        await using var __ = db;
        await ChatTestData.AddMessageAsync(db, group, other, "gone", T0.AddMinutes(1), revoked: true,
            attachmentJson: """{"url":"https://x/y.png","name":"y.png","fileType":"image"}""");
        await ChatTestData.AddMessageAsync(db, group, other, "ok", T0.AddMinutes(2),
            attachmentJson: """{"url":"https://x/a.pdf","name":"a.pdf","fileType":"file"}""",
            reactionsJson: """[{"emoji":"👍","userId":"00000000-0000-0000-0000-000000000001","userName":"Me"}]""");
        await ChatTestData.AddMessageAsync(db, group, other, "broken", T0.AddMinutes(3),
            attachmentJson: "{not json", reactionsJson: "also not json");

        var result = await Messages(db).HandleAsync(group.Id, me.Id, ChatTestData.StudentRoles, null, null);

        var items = result.Value!.Items;
        items.Should().HaveCount(3);
        items[0].IsRevoked.Should().BeTrue();
        items[0].Text.Should().BeNull();
        items[0].Attachment.Should().BeNull();
        items[1].Attachment!.Name.Should().Be("a.pdf");
        items[1].Reactions.Should().ContainSingle().Which.Emoji.Should().Be("👍");
        items[2].Attachment.Should().BeNull();
        items[2].Reactions.Should().BeEmpty();
    }

    [Fact]
    public async Task Members_HideEmailFromStudents_ShowToLecturer_AndFlagCurrentUser()
    {
        var (db, group, me, _) = await SeedAsync();
        await using var __ = db;
        var lecturer = await ChatTestData.AddUserAsync(db, "Lecturer");
        var klass = db.Classes.Single();
        klass.PrimaryLecturerId = lecturer.Id;
        await ChatTestData.AddUserMemberAsync(db, group, lecturer, ChatMemberRole.Lecturer, T0);
        var handler = new GetChatMembersQueryHandler(db, new ChatReadAccessHandler(db));

        var asStudent = await handler.HandleAsync(group.Id, me.Id, ChatTestData.StudentRoles);
        var asLecturer = await handler.HandleAsync(group.Id, lecturer.Id, ChatTestData.LecturerRoles);

        asStudent.Value!.Members.Should().OnlyContain(member => member.Email == null);
        asStudent.Value.Members.Single(member => member.IsCurrentUser).UserId.Should().Be(me.Id,
            "a student member is keyed by StudentId, so the linked account id must still resolve");
        asStudent.Value.Members.Where(member => !member.IsCurrentUser).Should().OnlyContain(member => member.UserId == null,
            "a student must not receive classmates' account ids");
        asLecturer.Value!.Members.Should().OnlyContain(member => member.Email != null && member.UserId != null);
        asLecturer.Value.Members.Single(member => member.IsCurrentUser).DisplayName.Should().Be("Lecturer");
    }

    [Fact]
    public async Task Members_ForbiddenForNonMember()
    {
        var (db, group, _, _) = await SeedAsync();
        await using var __ = db;
        var outsider = await ChatTestData.AddUserAsync(db, "Outsider");

        var result = await new GetChatMembersQueryHandler(db, new ChatReadAccessHandler(db))
            .HandleAsync(group.Id, outsider.Id, ChatTestData.StudentRoles);

        result.Error.Code.Should().Be(ErrorCodes.ClassAccessDenied);
    }
}
