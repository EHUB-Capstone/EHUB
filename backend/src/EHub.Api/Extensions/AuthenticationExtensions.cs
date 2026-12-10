using System;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.Tokens;
using EHub.Infrastructure.Identity;
using EHub.Shared.Constants;

namespace EHub.Api.Extensions;

public static class AuthenticationExtensions
{
    public static IServiceCollection AddAuth(this IServiceCollection services, IConfiguration configuration)
    {
        var jwtOptions = configuration.GetSection(JwtOptions.SectionName).Get<JwtOptions>();

        if (jwtOptions == null)
        {
            throw new InvalidOperationException("JWT configuration section is missing.");
        }

        if (string.IsNullOrWhiteSpace(jwtOptions.Issuer))
        {
            throw new InvalidOperationException("JWT Issuer is required.");
        }

        if (string.IsNullOrWhiteSpace(jwtOptions.Audience))
        {
            throw new InvalidOperationException("JWT Audience is required.");
        }

        if (string.IsNullOrWhiteSpace(jwtOptions.Secret))
        {
            throw new InvalidOperationException("JWT Secret is required.");
        }

        if (jwtOptions.Secret.Length < 32)
        {
            throw new InvalidOperationException("JWT Secret key must be at least 32 characters long.");
        }

        if (jwtOptions.AccessTokenExpirationMinutes <= 0)
        {
            throw new InvalidOperationException("JWT AccessTokenExpirationMinutes must be greater than 0.");
        }

        if (jwtOptions.RefreshTokenExpirationDays <= 0)
        {
            throw new InvalidOperationException("JWT RefreshTokenExpirationDays must be greater than 0.");
        }

        // Configure JWT Bearer Authentication
        services.AddAuthentication(options =>
        {
            options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
            options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
        })
        .AddJwtBearer(options =>
        {
            options.MapInboundClaims = false;
            options.TokenValidationParameters = new TokenValidationParameters
            {
                ValidateIssuer = true,
                ValidateAudience = true,
                ValidateLifetime = true,
                ValidateIssuerSigningKey = true,
                ValidIssuer = jwtOptions.Issuer,
                ValidAudience = jwtOptions.Audience,
                IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtOptions.Secret)),
                ClockSkew = TimeSpan.FromMinutes(1),
                NameClaimType = ClaimNames.UserId,
                RoleClaimType = ClaimNames.Role
            };

            // Diagnostic: log JWT validation failures
            options.Events = new JwtBearerEvents
            {
                OnMessageReceived = context =>
                {
                    // Browsers cannot set an Authorization header on a WebSocket, so the SignalR client sends the
                    // access token as a query parameter. It is read for the chat hub path only; the reverse proxy
                    // must not write that query string to its access log (see nginx configuration).
                    if (context.HttpContext.Request.Path.StartsWithSegments(EHub.Api.Realtime.ChatHub.Path))
                    {
                        var accessToken = context.Request.Query["access_token"].ToString();
                        if (!string.IsNullOrEmpty(accessToken)) context.Token = accessToken;
                        return Task.CompletedTask;
                    }

                    if (!context.HttpContext.WebSockets.IsWebSocketRequest ||
                        context.HttpContext.Request.Path != "/api/realtime/project-directions")
                        return Task.CompletedTask;

                    const string bearerProtocolPrefix = "ehub-bearer.";
                    var bearerProtocol = context.HttpContext.WebSockets.WebSocketRequestedProtocols
                        .FirstOrDefault(protocol => protocol.StartsWith(bearerProtocolPrefix, StringComparison.Ordinal));
                    if (bearerProtocol != null) context.Token = bearerProtocol[bearerProtocolPrefix.Length..];
                    return Task.CompletedTask;
                },
                OnAuthenticationFailed = context =>
                {
                    var logger = context.HttpContext.RequestServices
                        .GetRequiredService<ILoggerFactory>()
                        .CreateLogger("JwtAuthentication");
                    logger.LogWarning(
                        "JWT authentication failed with {ExceptionType}",
                        context.Exception.GetType().Name);
                    return Task.CompletedTask;
                },
                OnChallenge = context =>
                {
                    var logger = context.HttpContext.RequestServices
                        .GetRequiredService<ILoggerFactory>()
                        .CreateLogger("JwtAuthentication");
                    logger.LogDebug(
                        "JWT challenge issued with error code {AuthenticationError}",
                        context.Error);
                    return Task.CompletedTask;
                }
            };
        });

        return services;
    }
}
