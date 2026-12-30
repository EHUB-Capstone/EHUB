using EHub.Application.Common.Interfaces.Persistence;
using EHub.Domain.Entities;
using EHub.Shared.Constants;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using Microsoft.EntityFrameworkCore;

namespace EHub.Application.Features.Chat;

public sealed record ChatWriter(
    Guid UserId,
    ChatGroupMember Member,
    ChatGroup Group,
    string DisplayName,
    string SenderRole);

/// <summary>
/// Decides who may change a chat group. Writing needs an active membership (reading is wider: Admin and
/// assigned lecturers may read without joining) and the group must not be read-only (archived class).
/// </summary>
public sealed class ChatWriterResolver(IApplicationDbContext context)
{
    public async Task<Result<ChatWriter>> ResolveAsync(
        Guid chatGroupId,
        Guid userId,
        IReadOnlyCollection<string> roles,
        CancellationToken cancellationToken)
    {
        var member = await context.ActiveChatMembershipsOf(userId)
            .Include(item => item.ChatGroup)
            .Include(item => item.Student)
            .Include(item => item.User)
            .FirstOrDefaultAsync(item => item.ChatGroupId == chatGroupId, cancellationToken);

        if (member is null)
        {
            return Result.Failure<ChatWriter>(
                ErrorCodes.ClassAccessDenied,
                "You are not an active member of this chat group.");
        }

        if (member.ChatGroup.IsReadOnly)
        {
            return Result.Failure<ChatWriter>(ErrorCodes.ClassArchived, "This chat group is read-only.");
        }

        var displayName = member.Student?.FullName ?? member.User?.FullName;
        if (string.IsNullOrWhiteSpace(displayName))
        {
            displayName = await context.Users.AsNoTracking()
                .Where(user => user.Id == userId)
                .Select(user => user.FullName)
                .FirstOrDefaultAsync(cancellationToken) ?? "Member";
        }

        return Result.Success(new ChatWriter(userId, member, member.ChatGroup, displayName, ResolveRole(roles)));
    }

    /// <summary>The sender role shown next to a message: the most privileged system role of the caller.</summary>
    internal static string ResolveRole(IReadOnlyCollection<string> roles)
    {
        bool Has(string role) => roles.Contains(role, StringComparer.OrdinalIgnoreCase);
        if (Has(SystemRoles.Admin)) return "ADMIN";
        if (Has(SystemRoles.Lecturer)) return "LECTURER";
        if (Has(SystemRoles.Mentor)) return "MENTOR";
        return "STUDENT";
    }
}
