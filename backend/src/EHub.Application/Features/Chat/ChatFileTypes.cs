using System.IO.Compression;
using System.Text;

namespace EHub.Application.Features.Chat;

internal static class ChatFileTypes
{
    public const long MaxFileSizeBytes = 10 * 1024 * 1024;

    private static readonly HashSet<string> ImageExtensions = new(StringComparer.OrdinalIgnoreCase)
        { ".png", ".jpg", ".jpeg", ".webp", ".gif" };

    private static readonly HashSet<string> DocumentExtensions = new(StringComparer.OrdinalIgnoreCase)
        { ".pdf", ".docx", ".pptx", ".xlsx", ".txt" };

    public static bool IsAllowed(string extension) =>
        ImageExtensions.Contains(extension) || DocumentExtensions.Contains(extension);

    public static bool IsImage(string extension) => ImageExtensions.Contains(extension);

    /// <summary>Verifies the real content matches the extension; the declared content type is never trusted.</summary>
    public static bool HasValidContent(byte[] content, string extension)
    {
        if (content.Length == 0)
        {
            return false;
        }

        return extension.ToLowerInvariant() switch
        {
            ".png" => content.AsSpan().StartsWith(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A }),
            ".jpg" or ".jpeg" => content.AsSpan().StartsWith(new byte[] { 0xFF, 0xD8, 0xFF }),
            ".gif" => content.AsSpan().StartsWith("GIF87a"u8) || content.AsSpan().StartsWith("GIF89a"u8),
            ".webp" => content.Length >= 12 && content.AsSpan(0, 4).SequenceEqual("RIFF"u8) &&
                       content.AsSpan(8, 4).SequenceEqual("WEBP"u8),
            ".pdf" => content.AsSpan().StartsWith("%PDF-"u8),
            ".docx" => HasZipEntry(content, "word/document.xml"),
            ".pptx" => HasZipEntry(content, "ppt/presentation.xml"),
            ".xlsx" => HasZipEntry(content, "xl/workbook.xml"),
            ".txt" => IsPlainUtf8Text(content),
            _ => false
        };
    }

    private static bool HasZipEntry(byte[] content, string entryName)
    {
        try
        {
            using var stream = new MemoryStream(content, writable: false);
            using var zip = new ZipArchive(stream, ZipArchiveMode.Read);
            return zip.GetEntry(entryName) is not null;
        }
        catch (InvalidDataException)
        {
            return false;
        }
    }

    private static bool IsPlainUtf8Text(byte[] content)
    {
        if (Array.IndexOf(content, (byte)0) >= 0)
        {
            return false;
        }

        try
        {
            _ = new UTF8Encoding(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true).GetString(content);
            return true;
        }
        catch (DecoderFallbackException)
        {
            return false;
        }
    }
}
