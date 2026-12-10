using EHub.Shared.Constants;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;

namespace EHub.Api.Realtime;

/// <summary>
/// Receive-only hub: the server pushes chat events to it, and clients never invoke methods on it. Every
/// command (send, edit, revoke, react) goes through the REST API so it shares authorization, validation and
/// rate limiting with the rest of the system. Which events a user receives is decided by the server in
/// <c>ChatBroadcaster</c>, not by the client joining a room.
/// </summary>
[Authorize(Policy = SystemPolicies.AuthenticatedOnly)]
public sealed class ChatHub : Hub
{
    public const string Path = "/api/realtime/chat";
    public const string MessageCreatedEvent = "MessageCreated";
    public const string MessageUpdatedEvent = "MessageUpdated";
}
