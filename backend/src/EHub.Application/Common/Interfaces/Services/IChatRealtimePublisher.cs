using EHub.Contracts.Chat;

namespace EHub.Application.Common.Interfaces.Services;

/// <summary>
/// Pushes chat events to connected clients. Delivery is best-effort: the database is the source of truth
/// and clients reconcile through the REST API after a reconnect.
/// </summary>
public interface IChatRealtimePublisher
{
    Task PublishMessageCreatedAsync(
        IReadOnlyCollection<Guid> recipientUserIds,
        ChatMessageResponse message,
        CancellationToken cancellationToken = default);

    /// <summary>Edit, revoke and reaction changes all publish the full updated message.</summary>
    Task PublishMessageUpdatedAsync(
        IReadOnlyCollection<Guid> recipientUserIds,
        ChatMessageResponse message,
        CancellationToken cancellationToken = default);
}
