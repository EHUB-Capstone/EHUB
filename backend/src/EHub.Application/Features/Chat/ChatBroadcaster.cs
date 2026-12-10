using EHub.Application.Common.Interfaces.Persistence;
using EHub.Application.Common.Interfaces.Services;
using EHub.Contracts.Chat;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace EHub.Application.Features.Chat;

/// <summary>
/// Pushes a committed change to everyone who may see the group. The recipient list is recomputed from the
/// database on every push, so a member removed by the membership synchronizer stops receiving events at once
/// without tracking connections. Admins are not pushed to; they read through the REST API.
/// </summary>
public sealed class ChatBroadcaster(
    IApplicationDbContext context,
    IChatRealtimePublisher publisher,
    ILogger<ChatBroadcaster> logger)
{
    public Task BroadcastCreatedAsync(ChatMessageResponse message, CancellationToken cancellationToken) =>
        BroadcastAsync(message, created: true, cancellationToken);

    public Task BroadcastUpdatedAsync(ChatMessageResponse message, CancellationToken cancellationToken) =>
        BroadcastAsync(message, created: false, cancellationToken);

    private async Task BroadcastAsync(ChatMessageResponse message, bool created, CancellationToken cancellationToken)
    {
        // The change is already saved; a push failure must never fail the command that caused it.
        try
        {
            var recipients = await ResolveRecipientsAsync(message.ChatGroupId, cancellationToken);
            if (recipients.Count == 0)
            {
                return;
            }

            if (created)
            {
                await publisher.PublishMessageCreatedAsync(recipients, message, cancellationToken);
            }
            else
            {
                await publisher.PublishMessageUpdatedAsync(recipients, message, cancellationToken);
            }
        }
        catch (Exception exception)
        {
            logger.LogWarning(exception, "Chat push failed for group {ChatGroupId}; clients will catch up through the API.",
                message.ChatGroupId);
        }
    }

    private async Task<IReadOnlyCollection<Guid>> ResolveRecipientsAsync(Guid chatGroupId, CancellationToken cancellationToken)
    {
        var memberAccounts = await context.ChatGroupMembers.AsNoTracking()
            .Where(member => member.ChatGroupId == chatGroupId && member.IsActive && !member.IsDeleted)
            .Select(member => member.UserId ?? (member.Student != null ? member.Student.UserId : null))
            .ToListAsync(cancellationToken);

        var classStaff = await context.ChatGroups.AsNoTracking()
            .Where(group => group.Id == chatGroupId)
            .Select(group => new
            {
                group.Class.PrimaryLecturerId,
                Assigned = group.Class.ClassLecturers.Select(item => item.LecturerId).ToList()
            })
            .FirstOrDefaultAsync(cancellationToken);

        var recipients = new HashSet<Guid>();
        foreach (var account in memberAccounts)
        {
            if (account.HasValue) recipients.Add(account.Value);
        }

        if (classStaff is not null)
        {
            if (classStaff.PrimaryLecturerId.HasValue) recipients.Add(classStaff.PrimaryLecturerId.Value);
            foreach (var lecturerId in classStaff.Assigned) recipients.Add(lecturerId);
        }

        return recipients;
    }
}
