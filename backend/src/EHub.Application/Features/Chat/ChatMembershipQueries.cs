using EHub.Application.Common.Interfaces.Persistence;
using EHub.Domain.Entities;

namespace EHub.Application.Features.Chat;

internal static class ChatMembershipQueries
{
    /// <summary>
    /// Active chat memberships of a signed-in user. A member row is keyed either by UserId
    /// (lecturer, mentor) or by StudentId, so the student's linked account must be matched too.
    /// </summary>
    public static IQueryable<ChatGroupMember> ActiveChatMembershipsOf(
        this IApplicationDbContext context,
        Guid userId) =>
        context.ChatGroupMembers.Where(member =>
            member.IsActive &&
            !member.IsDeleted &&
            (member.UserId == userId || (member.Student != null && member.Student.UserId == userId)));
}
