using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using EHub.IntegrationTests.Common;
using FluentAssertions;

namespace EHub.IntegrationTests.Chat;

/// <summary>Every chat endpoint and the realtime hub must refuse an unauthenticated caller.</summary>
[Collection("Sequential")]
public sealed class ChatAuthenticationIntegrationTests(CustomWebApplicationFactory factory)
{
    private static readonly Guid GroupId = Guid.NewGuid();
    private static readonly Guid MessageId = Guid.NewGuid();

    public static TheoryData<string, string> Endpoints => new()
    {
        { "GET", "/api/chat/groups" },
        { "GET", $"/api/chat/groups/{GroupId}/members" },
        { "GET", $"/api/chat/groups/{GroupId}/messages" },
        { "PATCH", $"/api/chat/groups/{GroupId}/nickname" },
        { "POST", $"/api/chat/groups/{GroupId}/read" },
        { "POST", $"/api/chat/groups/{GroupId}/messages" },
        { "PATCH", $"/api/chat/groups/{GroupId}/messages/{MessageId}" },
        { "POST", $"/api/chat/groups/{GroupId}/messages/{MessageId}/revoke" },
        { "POST", $"/api/chat/groups/{GroupId}/messages/{MessageId}/reactions" },
        { "POST", $"/api/chat/groups/{GroupId}/attachments" },
    };

    [Theory]
    [MemberData(nameof(Endpoints))]
    public async Task Endpoint_WithoutToken_Returns401(string method, string url)
    {
        using var client = factory.CreateClient();
        using var request = new HttpRequestMessage(new HttpMethod(method), url);
        if (method is "POST" or "PATCH")
        {
            request.Content = JsonContent.Create(new { });
        }

        using var response = await client.SendAsync(request);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Hub_Negotiate_WithoutToken_Returns401()
    {
        using var client = factory.CreateClient();

        using var response = await client.PostAsync("/api/realtime/chat/negotiate?negotiateVersion=1", content: null);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Hub_Negotiate_WithGarbageQueryToken_Returns401()
    {
        using var client = factory.CreateClient();

        using var response = await client.PostAsync(
            "/api/realtime/chat/negotiate?negotiateVersion=1&access_token=not-a-jwt", content: null);

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Endpoint_WithGarbageBearerToken_Returns401()
    {
        using var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "not-a-jwt");

        using var response = await client.GetAsync("/api/chat/groups");

        response.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }
}
