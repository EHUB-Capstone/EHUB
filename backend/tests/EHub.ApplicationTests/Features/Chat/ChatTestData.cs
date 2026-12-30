using EHub.Domain.Entities;
using EHub.Domain.Enums;
using EHub.Infrastructure.Persistence;
using EHub.Shared.Constants;
using Microsoft.EntityFrameworkCore;

namespace EHub.ApplicationTests.Features.Chat;

internal static class ChatTestData
{
    public static readonly string[] StudentRoles = [SystemRoles.Student];
    public static readonly string[] LecturerRoles = [SystemRoles.Lecturer];
    public static readonly string[] AdminRoles = [SystemRoles.Admin];

    public static AppDbContext NewContext() =>
        new(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    public static async Task<User> AddUserAsync(AppDbContext db, string name)
    {
        var user = new User { FullName = name, Email = $"{Guid.NewGuid():N}@example.test" };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user;
    }

    public static async Task<Class> AddClassAsync(AppDbContext db, string code, Guid? primaryLecturerId = null)
    {
        var item = new Class { ClassCode = code, PrimaryLecturerId = primaryLecturerId };
        db.Classes.Add(item);
        await db.SaveChangesAsync();
        return item;
    }

    public static async Task<ChatGroup> AddGroupAsync(
        AppDbContext db, Class owner, string name, DateTime? lastMessageAt = null, bool readOnly = false)
    {
        var group = new ChatGroup
        {
            ClassId = owner.Id,
            GroupName = name,
            GroupType = ChatGroupType.ClassGroup,
            CreatedById = Guid.NewGuid(),
            IsReadOnly = readOnly,
            LastMessageAt = lastMessageAt
        };
        db.ChatGroups.Add(group);
        await db.SaveChangesAsync();
        return group;
    }

    /// <summary>A student whose chat membership is keyed by StudentId, as the synchronizer creates it.</summary>
    public static async Task<(User Account, ChatGroupMember Member)> AddStudentMemberAsync(
        AppDbContext db, ChatGroup group, string name, DateTime joinedAt, DateTime? lastReadAt = null)
    {
        var account = await AddUserAsync(db, name);
        var student = new Student { FullName = name, Email = account.Email, UserId = account.Id, RollNumber = $"SE{Guid.NewGuid():N}"[..8] };
        db.Students.Add(student);
        var member = new ChatGroupMember
        {
            ChatGroupId = group.Id,
            StudentId = student.Id,
            Role = ChatMemberRole.Student,
            JoinedAt = joinedAt,
            LastReadAt = lastReadAt
        };
        db.ChatGroupMembers.Add(member);
        await db.SaveChangesAsync();
        return (account, member);
    }

    /// <summary>A lecturer or mentor whose chat membership is keyed by UserId.</summary>
    public static async Task<ChatGroupMember> AddUserMemberAsync(
        AppDbContext db, ChatGroup group, User account, ChatMemberRole role, DateTime joinedAt)
    {
        var member = new ChatGroupMember { ChatGroupId = group.Id, UserId = account.Id, Role = role, JoinedAt = joinedAt };
        db.ChatGroupMembers.Add(member);
        await db.SaveChangesAsync();
        return member;
    }

    /// <summary>CreatedAt is stamped by SaveChanges on insert, so the test time is applied by a second save.</summary>
    public static async Task<ChatMessage> AddMessageAsync(
        AppDbContext db, ChatGroup group, User sender, string text, DateTime at, bool revoked = false,
        string? attachmentJson = null, string? reactionsJson = null)
    {
        var message = new ChatMessage
        {
            ChatGroupId = group.Id,
            SenderUserId = sender.Id,
            SenderName = sender.FullName,
            SenderRole = "STUDENT",
            Text = text,
            IsRevoked = revoked,
            AttachmentJson = attachmentJson,
            ReactionsJson = reactionsJson
        };
        db.ChatMessages.Add(message);
        await db.SaveChangesAsync();
        message.CreatedAt = at;
        await db.SaveChangesAsync();
        return message;
    }
}
