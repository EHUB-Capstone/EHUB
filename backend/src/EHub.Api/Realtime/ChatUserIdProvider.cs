using EHub.Shared.Constants;
using Microsoft.AspNetCore.SignalR;

namespace EHub.Api.Realtime;

/// <summary>Identifies a SignalR user by the JWT subject, in canonical Guid text, to match publisher targeting.</summary>
public sealed class ChatUserIdProvider : IUserIdProvider
{
    public string? GetUserId(HubConnectionContext connection)
    {
        var claim = connection.User?.FindFirst(ClaimNames.UserId)?.Value;
        return Guid.TryParse(claim, out var userId) ? userId.ToString() : null;
    }
}
