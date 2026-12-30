using EHub.Application.Features.Chat.GetMyChatGroups;
using EHub.Domain.Enums;
using EHub.Shared.Errors;
using FluentAssertions;

namespace EHub.ApplicationTests.Features.Chat;

public sealed class ChatGroupListTests
{
    private static readonly DateTime T0 = new(2026, 12, 1, 8, 0, 0, DateTimeKind.Utc);

    [Fact]
    public async Task Student_SeesOnlyOwnGroups_NewestActivityFirst_EmptyGroupsLast()
    {
        await using var db = ChatTestData.NewContext();
        var klass = await ChatTestData.AddClassAsync(db, "EXE101");
        var quiet = await ChatTestData.AddGroupAsync(db, klass, "A quiet");
        var older = await ChatTestData.AddGroupAsync(db, klass, "B older", T0.AddHours(1));
        var newer = await ChatTestData.AddGroupAsync(db, klass, "C newer", T0.AddHours(2));
        var foreign = await ChatTestData.AddGroupAsync(db, klass, "D foreign", T0.AddHours(3));
        var (me, _) = await ChatTestData.AddStudentMemberAsync(db, quiet, "Me", T0);
        await AddExistingStudentToGroupAsync(db, me, older, T0);
        await AddExistingStudentToGroupAsync(db, me, newer, T0);
        var stranger = await ChatTestData.AddUserAsync(db, "Stranger");
        await ChatTestData.AddUserMemberAsync(db, foreign, stranger, ChatMemberRole.Member, T0);

        var result = await new GetMyChatGroupsQueryHandler(db)
            .HandleAsync(me.Id, ChatTestData.StudentRoles);

        result.IsSuccess.Should().BeTrue();
        result.Value!.Select(group => group.GroupName).Should().ContainInOrder("C newer", "B older", "A quiet");
        result.Value.Should().NotContain(group => group.GroupName == "D foreign", "membership gates visibility");
    }

    [Fact]
    public async Task Unread_CountsOthersMessagesAfterReadPointer_SkipsOwnAndRevoked()
    {
        await using var db = ChatTestData.NewContext();
        var klass = await ChatTestData.AddClassAsync(db, "EXE101");
        var group = await ChatTestData.AddGroupAsync(db, klass, "Team", T0.AddMinutes(50));
        var (me, _) = await ChatTestData.AddStudentMemberAsync(db, group, "Me", T0, lastReadAt: T0.AddMinutes(10));
        var other = await ChatTestData.AddUserAsync(db, "Other");

        await ChatTestData.AddMessageAsync(db, group, other, "before pointer", T0.AddMinutes(5));
        await ChatTestData.AddMessageAsync(db, group, other, "unread 1", T0.AddMinutes(20));
        await ChatTestData.AddMessageAsync(db, group, other, "unread 2", T0.AddMinutes(30));
        await ChatTestData.AddMessageAsync(db, group, me, "mine", T0.AddMinutes(40));
        await ChatTestData.AddMessageAsync(db, group, other, "revoked", T0.AddMinutes(50), revoked: true);

        var result = await new GetMyChatGroupsQueryHandler(db).HandleAsync(me.Id, ChatTestData.StudentRoles);

        result.Value!.Single().UnreadCount.Should().Be(2);
    }

    [Fact]
    public async Task Unread_NewMemberDoesNotSeeBacklogBeforeJoining()
    {
        await using var db = ChatTestData.NewContext();
        var klass = await ChatTestData.AddClassAsync(db, "EXE101");
        var group = await ChatTestData.AddGroupAsync(db, klass, "Team", T0.AddMinutes(30));
        var other = await ChatTestData.AddUserAsync(db, "Other");
        await ChatTestData.AddMessageAsync(db, group, other, "old backlog", T0.AddMinutes(5));
        await ChatTestData.AddMessageAsync(db, group, other, "after join", T0.AddMinutes(30));
        // LastReadAt is null, so JoinedAt is the baseline.
        var (me, _) = await ChatTestData.AddStudentMemberAsync(db, group, "Me", T0.AddMinutes(10));

        var result = await new GetMyChatGroupsQueryHandler(db).HandleAsync(me.Id, ChatTestData.StudentRoles);

        result.Value!.Single().UnreadCount.Should().Be(1);
    }

    [Fact]
    public async Task Unread_IsZeroWhenReadPointerIsAtOrAfterLastMessage()
    {
        await using var db = ChatTestData.NewContext();
        var klass = await ChatTestData.AddClassAsync(db, "EXE101");
        var group = await ChatTestData.AddGroupAsync(db, klass, "Team", T0.AddMinutes(30));
        var (me, _) = await ChatTestData.AddStudentMemberAsync(db, group, "Me", T0, lastReadAt: T0.AddMinutes(30));
        var other = await ChatTestData.AddUserAsync(db, "Other");
        await ChatTestData.AddMessageAsync(db, group, other, "seen", T0.AddMinutes(30));

        var result = await new GetMyChatGroupsQueryHandler(db).HandleAsync(me.Id, ChatTestData.StudentRoles);

        result.Value!.Single().UnreadCount.Should().Be(0);
    }

    [Fact]
    public async Task LastMessage_HidesRevokedText_AndExposesClassCode()
    {
        await using var db = ChatTestData.NewContext();
        var klass = await ChatTestData.AddClassAsync(db, "EXE101");
        var group = await ChatTestData.AddGroupAsync(db, klass, "Team", T0.AddMinutes(30));
        var (me, _) = await ChatTestData.AddStudentMemberAsync(db, group, "Me", T0);
        var other = await ChatTestData.AddUserAsync(db, "Other");
        await ChatTestData.AddMessageAsync(db, group, other, "secret words", T0.AddMinutes(30), revoked: true);

        var result = await new GetMyChatGroupsQueryHandler(db).HandleAsync(me.Id, ChatTestData.StudentRoles);

        var response = result.Value!.Single();
        response.ClassCode.Should().Be("EXE101");
        response.LastMessage!.IsRevoked.Should().BeTrue();
        response.LastMessage.Text.Should().BeNull();
    }

    [Fact]
    public async Task Lecturer_SeesOnlyAssignedClasses_AdminSeesAll()
    {
        await using var db = ChatTestData.NewContext();
        var lecturer = await ChatTestData.AddUserAsync(db, "Lecturer");
        var otherLecturer = await ChatTestData.AddUserAsync(db, "Other lecturer");
        var mine = await ChatTestData.AddClassAsync(db, "MINE", lecturer.Id);
        var theirs = await ChatTestData.AddClassAsync(db, "THEIRS", otherLecturer.Id);
        await ChatTestData.AddGroupAsync(db, mine, "Mine group");
        await ChatTestData.AddGroupAsync(db, theirs, "Theirs group");
        var handler = new GetMyChatGroupsQueryHandler(db);

        var asLecturer = await handler.HandleAsync(lecturer.Id, ChatTestData.LecturerRoles);
        var asAdmin = await handler.HandleAsync(Guid.NewGuid(), ChatTestData.AdminRoles);

        asLecturer.Value!.Select(group => group.GroupName).Should().Equal("Mine group");
        asAdmin.Value!.Should().HaveCount(2);
    }

    [Fact]
    public async Task EmptyUserId_IsUnauthorized()
    {
        await using var db = ChatTestData.NewContext();

        var result = await new GetMyChatGroupsQueryHandler(db).HandleAsync(Guid.Empty, ChatTestData.StudentRoles);

        result.IsFailure.Should().BeTrue();
        result.Error.Code.Should().Be(ErrorCodes.CommonUnauthorizedError);
    }

    private static async Task AddExistingStudentToGroupAsync(
        EHub.Infrastructure.Persistence.AppDbContext db, EHub.Domain.Entities.User account,
        EHub.Domain.Entities.ChatGroup target, DateTime joinedAt)
    {
        var student = db.Students.Single(item => item.UserId == account.Id);
        db.ChatGroupMembers.Add(new EHub.Domain.Entities.ChatGroupMember
        {
            ChatGroupId = target.Id,
            StudentId = student.Id,
            Role = ChatMemberRole.Student,
            JoinedAt = joinedAt
        });
        await db.SaveChangesAsync();
    }
}
