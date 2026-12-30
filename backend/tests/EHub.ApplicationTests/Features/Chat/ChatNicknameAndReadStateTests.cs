using EHub.Application.Common.Interfaces.Services;
using EHub.Application.Features.Chat;
using EHub.Application.Features.Chat.MarkChatRead;
using EHub.Application.Features.Chat.UpdateChatNickname;
using EHub.Contracts.Chat;
using EHub.Domain.Enums;
using EHub.Shared.Errors;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using NSubstitute;

namespace EHub.ApplicationTests.Features.Chat;

public sealed class ChatNicknameAndReadStateTests
{
    private static readonly DateTime Now = new(2026, 12, 9, 10, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime T0 = new(2026, 12, 1, 8, 0, 0, DateTimeKind.Utc);

    private static UpdateChatNicknameCommandHandler Nickname(EHub.Infrastructure.Persistence.AppDbContext db) =>
        new(db, new UpdateChatNicknameRequestValidator());

    private static MarkChatReadCommandHandler MarkRead(EHub.Infrastructure.Persistence.AppDbContext db)
    {
        var clock = Substitute.For<IDateTimeProvider>();
        clock.UtcNow.Returns(Now);
        return new MarkChatReadCommandHandler(db, new ChatReadAccessHandler(db), clock);
    }

    [Fact]
    public async Task Nickname_StudentKeyedByStudentId_CanSetTrimAndClear()
    {
        await using var db = ChatTestData.NewContext();
        var group = await ChatTestData.AddGroupAsync(db, await ChatTestData.AddClassAsync(db, "EXE101"), "Team");
        var (me, member) = await ChatTestData.AddStudentMemberAsync(db, group, "Me", T0);
        var handler = Nickname(db);

        var set = await handler.HandleAsync(group.Id, me.Id, new UpdateChatNicknameRequest { Nickname = "  Captain  " });
        set.Value!.Nickname.Should().Be("Captain");
        (await db.ChatGroupMembers.AsNoTracking().SingleAsync(item => item.Id == member.Id)).Nickname.Should().Be("Captain");

        var cleared = await handler.HandleAsync(group.Id, me.Id, new UpdateChatNicknameRequest { Nickname = "   " });
        cleared.Value!.Nickname.Should().BeNull();
    }

    [Fact]
    public async Task Nickname_RejectsOver50Chars_NonMember_AndReadOnlyGroup()
    {
        await using var db = ChatTestData.NewContext();
        var klass = await ChatTestData.AddClassAsync(db, "EXE101");
        var open = await ChatTestData.AddGroupAsync(db, klass, "Open");
        var archived = await ChatTestData.AddGroupAsync(db, klass, "Archived", readOnly: true);
        var (me, _) = await ChatTestData.AddStudentMemberAsync(db, open, "Me", T0);
        var student = db.Students.Single(item => item.UserId == me.Id);
        db.ChatGroupMembers.Add(new EHub.Domain.Entities.ChatGroupMember
        {
            ChatGroupId = archived.Id, StudentId = student.Id, Role = ChatMemberRole.Student, JoinedAt = T0
        });
        await db.SaveChangesAsync();
        var outsider = await ChatTestData.AddUserAsync(db, "Outsider");
        var handler = Nickname(db);

        var tooLong = await handler.HandleAsync(open.Id, me.Id, new UpdateChatNicknameRequest { Nickname = new string('x', 51) });
        var nonMember = await handler.HandleAsync(open.Id, outsider.Id, new UpdateChatNicknameRequest { Nickname = "hi" });
        var readOnly = await handler.HandleAsync(archived.Id, me.Id, new UpdateChatNicknameRequest { Nickname = "hi" });

        tooLong.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
        nonMember.Error.Code.Should().Be(ErrorCodes.ClassAccessDenied);
        readOnly.Error.Code.Should().Be(ErrorCodes.ClassArchived);
    }

    [Fact]
    public async Task MarkRead_AdvancesPointer_NeverMovesBackwards()
    {
        await using var db = ChatTestData.NewContext();
        var group = await ChatTestData.AddGroupAsync(db, await ChatTestData.AddClassAsync(db, "EXE101"), "Team");
        var (me, member) = await ChatTestData.AddStudentMemberAsync(db, group, "Me", T0);
        var handler = MarkRead(db);

        var first = await handler.HandleAsync(group.Id, me.Id, ChatTestData.StudentRoles,
            new MarkChatReadRequest { ReadUpTo = T0.AddHours(5) });
        first.Value!.LastReadAt.Should().Be(T0.AddHours(5));

        var older = await handler.HandleAsync(group.Id, me.Id, ChatTestData.StudentRoles,
            new MarkChatReadRequest { ReadUpTo = T0.AddHours(2) });
        older.Value!.LastReadAt.Should().Be(T0.AddHours(5), "the pointer never moves backwards");
        (await db.ChatGroupMembers.AsNoTracking().SingleAsync(item => item.Id == member.Id))
            .LastReadAt.Should().Be(T0.AddHours(5));
    }

    [Fact]
    public async Task MarkRead_ClampsFutureTimeToNow_AndDefaultsToNow()
    {
        await using var db = ChatTestData.NewContext();
        var group = await ChatTestData.AddGroupAsync(db, await ChatTestData.AddClassAsync(db, "EXE101"), "Team");
        var (me, _) = await ChatTestData.AddStudentMemberAsync(db, group, "Me", T0);
        var handler = MarkRead(db);

        var future = await handler.HandleAsync(group.Id, me.Id, ChatTestData.StudentRoles,
            new MarkChatReadRequest { ReadUpTo = Now.AddDays(30) });
        future.Value!.LastReadAt.Should().Be(Now, "a client cannot mark messages that do not exist yet");

        var (other, _) = await ChatTestData.AddStudentMemberAsync(db, group, "Other", T0);
        var omitted = await handler.HandleAsync(group.Id, other.Id, ChatTestData.StudentRoles, new MarkChatReadRequest());
        omitted.Value!.LastReadAt.Should().Be(Now);
    }

    [Fact]
    public async Task MarkRead_ForbiddenForNonMember_AndNoOpForLecturerWithoutMemberRow()
    {
        await using var db = ChatTestData.NewContext();
        var lecturer = await ChatTestData.AddUserAsync(db, "Lecturer");
        var klass = await ChatTestData.AddClassAsync(db, "EXE101", lecturer.Id);
        var group = await ChatTestData.AddGroupAsync(db, klass, "Team");
        await ChatTestData.AddStudentMemberAsync(db, group, "Me", T0);
        var outsider = await ChatTestData.AddUserAsync(db, "Outsider");
        var handler = MarkRead(db);

        var forbidden = await handler.HandleAsync(group.Id, outsider.Id, ChatTestData.StudentRoles, new MarkChatReadRequest());
        var lecturerResult = await handler.HandleAsync(group.Id, lecturer.Id, ChatTestData.LecturerRoles, new MarkChatReadRequest());

        forbidden.Error.Code.Should().Be(ErrorCodes.ClassAccessDenied);
        lecturerResult.IsSuccess.Should().BeTrue();
        lecturerResult.Value!.LastReadAt.Should().BeNull();
    }
}
