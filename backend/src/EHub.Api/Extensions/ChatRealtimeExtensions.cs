using EHub.Api.Realtime;
using EHub.Application.Common.Interfaces.Services;
using Microsoft.AspNetCore.SignalR;

namespace EHub.Api.Extensions;

public static class ChatRealtimeExtensions
{
    public static IServiceCollection AddChatRealtime(this IServiceCollection services)
    {
        services.AddSignalR();
        services.AddSingleton<IUserIdProvider, ChatUserIdProvider>();
        services.AddSingleton<IChatRealtimePublisher, SignalRChatRealtimePublisher>();
        return services;
    }

    public static IEndpointRouteBuilder MapChatRealtime(this IEndpointRouteBuilder endpoints)
    {
        endpoints.MapHub<ChatHub>(ChatHub.Path).RequireAuthorization();
        return endpoints;
    }
}
