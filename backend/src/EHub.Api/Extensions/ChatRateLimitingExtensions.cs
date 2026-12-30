using System.Security.Claims;
using System.Threading.RateLimiting;
using EHub.Shared.Constants;
using Microsoft.AspNetCore.RateLimiting;

namespace EHub.Api.Extensions;

public static class ChatRateLimitPolicies
{
    public const string Send = "chat-send";
    public const string Upload = "chat-upload";
}

public static class ChatRateLimitingExtensions
{
    public static IServiceCollection AddChatRateLimiting(this IServiceCollection services, IConfiguration configuration)
    {
        var sendLimit = configuration.GetValue<int?>("ChatRateLimiting:MessagesPerUserPerMinute") is > 0 and var send ? send : 60;
        var uploadLimit = configuration.GetValue<int?>("ChatRateLimiting:UploadsPerUserPerMinute") is > 0 and var upload ? upload : 10;

        services.Configure<RateLimiterOptions>(options =>
        {
            options.AddPolicy(ChatRateLimitPolicies.Send, context => Partition(context, sendLimit));
            options.AddPolicy(ChatRateLimitPolicies.Upload, context => Partition(context, uploadLimit));
        });

        return services;
    }

    private static RateLimitPartition<string> Partition(HttpContext context, int permitLimit) =>
        RateLimitPartition.GetFixedWindowLimiter(
            context.User.FindFirst(ClaimNames.UserId)?.Value ?? context.User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? "anonymous",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = permitLimit,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            });
}
