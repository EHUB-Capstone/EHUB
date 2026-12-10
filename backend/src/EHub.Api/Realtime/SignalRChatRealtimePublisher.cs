using EHub.Application.Common.Interfaces.Services;
using EHub.Contracts.Chat;
using Microsoft.AspNetCore.SignalR;

namespace EHub.Api.Realtime;

public sealed class SignalRChatRealtimePublisher(IHubContext<ChatHub> hub) : IChatRealtimePublisher
{
    public Task PublishMessageCreatedAsync(
        IReadOnlyCollection<Guid> recipientUserIds, ChatMessageResponse message, CancellationToken cancellationToken = default) =>
        SendAsync(ChatHub.MessageCreatedEvent, recipientUserIds, message, cancellationToken);

    public Task PublishMessageUpdatedAsync(
        IReadOnlyCollection<Guid> recipientUserIds, ChatMessageResponse message, CancellationToken cancellationToken = default) =>
        SendAsync(ChatHub.MessageUpdatedEvent, recipientUserIds, message, cancellationToken);

    private Task SendAsync(
        string eventName, IReadOnlyCollection<Guid> recipientUserIds, ChatMessageResponse message, CancellationToken cancellationToken) =>
        hub.Clients.Users(recipientUserIds.Select(id => id.ToString()).ToList())
            .SendAsync(eventName, message, cancellationToken);
}
