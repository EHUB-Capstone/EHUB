using System.Text.Json;
using EHub.Contracts.Chat;

namespace EHub.Application.Features.Chat;

/// <summary>
/// Reads the jsonb columns of <c>ChatMessage</c>. Stored shape (camelCase):
/// attachment <c>{url,name,fileType}</c>, reactions <c>[{emoji,userId,userName}]</c>, mentions <c>[{userId,name}]</c>.
/// Malformed content never fails a read; it is treated as absent.
/// </summary>
internal static class ChatMessageJson
{
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web);

    public static ChatAttachmentResponse? ReadAttachment(string? json) =>
        Read<ChatAttachmentResponse>(json);

    public static IReadOnlyList<ChatReactionResponse> ReadReactions(string? json) =>
        Read<List<ChatReactionResponse>>(json) ?? [];

    public static IReadOnlyList<ChatMentionResponse> ReadMentions(string? json) =>
        Read<List<ChatMentionResponse>>(json) ?? [];

    public static string? Write<T>(T? value) where T : class =>
        value is null ? null : JsonSerializer.Serialize(value, Options);

    private static T? Read<T>(string? json) where T : class
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return null;
        }

        try
        {
            return JsonSerializer.Deserialize<T>(json, Options);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
