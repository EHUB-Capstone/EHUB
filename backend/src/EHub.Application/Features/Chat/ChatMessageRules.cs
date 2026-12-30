using System.Globalization;
using System.Text;

namespace EHub.Application.Features.Chat;

internal static class ChatMessageRules
{
    public const int MaxTextLength = 2000;
    public const int MaxMentions = 20;
    public const int MaxAttachmentNameLength = 200;
    public const int MaxAttachmentUrlLength = 1000;
    public const string ImageFileType = "image";
    public const string DocumentFileType = "file";

    /// <summary>The picker offers these six; the server accepts nothing else so reactions stay comparable.</summary>
    public static readonly IReadOnlyList<string> AllowedReactions = ["👍", "❤️", "😂", "😮", "😢", "👏"];

    public static string? NormalizeText(string? text)
    {
        var trimmed = text?.Trim();
        return string.IsNullOrEmpty(trimmed) ? null : trimmed;
    }

    /// <summary>
    /// A sticker is exactly one emoji: one text element made only of symbols, modifiers, variation
    /// selectors and joiners. Letters, digits and whitespace are rejected so it cannot carry free text.
    /// </summary>
    public static bool IsValidSticker(string? emoji)
    {
        if (string.IsNullOrEmpty(emoji) || emoji.Length > 16)
        {
            return false;
        }

        if (new StringInfo(emoji).LengthInTextElements != 1)
        {
            return false;
        }

        var hasSymbol = false;
        foreach (var rune in emoji.EnumerateRunes())
        {
            switch (Rune.GetUnicodeCategory(rune))
            {
                case UnicodeCategory.OtherSymbol:
                case UnicodeCategory.MathSymbol:
                    hasSymbol = true;
                    break;
                case UnicodeCategory.ModifierSymbol:
                case UnicodeCategory.NonSpacingMark:
                case UnicodeCategory.Format:
                    break;
                default:
                    return false;
            }
        }

        return hasSymbol;
    }

    /// <summary>
    /// An attachment is trusted only if it was produced by the upload endpoint for this very group:
    /// an https Cloudinary URL inside the group's folder. This blocks arbitrary or script URLs.
    /// </summary>
    public static bool IsOwnUpload(string? url, Guid chatGroupId)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) ||
            uri.Scheme != Uri.UriSchemeHttps ||
            !uri.Host.EndsWith(".cloudinary.com", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        return uri.AbsolutePath.Contains($"/ehub/chat/{chatGroupId:N}/", StringComparison.Ordinal);
    }
}
