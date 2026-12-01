using System.IO.Compression;
using System.Text;
using System.Xml;
using System.Xml.Linq;
using EHub.Application.Common.Interfaces.Services;
using EHub.Application.Common.Interfaces.Storage;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using UglyToad.PdfPig;
using UglyToad.PdfPig.DocumentLayoutAnalysis.TextExtractor;

namespace EHub.Infrastructure.Mentoring;

public sealed class MentorCvTextReader(IDocumentPreviewConverter converter) : IMentorCvTextReader
{
    private const int MaximumTextLength = 60_000;
    private const int MaximumXmlBytes = 2 * 1024 * 1024;

    public async Task<Result<string>> ReadAsync(byte[] content, string extension, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (content.Length is <= 0 or > 10 * 1024 * 1024) return Invalid();
        try
        {
            string text;
            if (extension == ".docx") text = ReadDocx(content, cancellationToken);
            else if (extension is ".pdf" or ".doc")
            {
                if (extension == ".doc")
                {
                    var converted = await converter.ConvertToPdfAsync(content, extension, cancellationToken);
                    if (converted.IsFailure)
                        return converted.Error.Code == ErrorCodes.WorkspaceFilePreviewUnavailable
                            ? Result.Failure<string>(ErrorCodes.MentorCvExtractionUnavailable,
                                "Chưa thể đọc file DOC. Vui lòng thử lại hoặc chuyển CV sang DOCX/PDF có văn bản.")
                            : Invalid();
                    content = converted.Value.Content;
                }
                text = ReadPdf(content, cancellationToken);
            }
            else return Invalid();
            return string.IsNullOrWhiteSpace(text)
                ? Result.Failure<string>(ErrorCodes.CommonValidationError,
                    "CV không có văn bản đọc được. PDF scan/ảnh cần được OCR hoặc chuyển sang DOCX trước khi tải lên.")
                : Result.Success(text);
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception exception) when (exception is not OutOfMemoryException)
        {
            // Parser exceptions can contain document contents. Never log them or expose them to the client.
            return Invalid();
        }
    }

    public async Task<Result<byte[]>> PreviewPdfAsync(byte[] content, string extension, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if (content.Length is <= 0 or > 10 * 1024 * 1024 || extension is not (".pdf" or ".doc" or ".docx"))
            return Result.Failure<byte[]>(ErrorCodes.CommonValidationError,
                "Không thể xem trước CV. Hãy dùng PDF, DOC hoặc DOCX hợp lệ, tối đa 10 MB.");
        if (extension == ".pdf") return Result.Success(content);

        var converted = await converter.ConvertToPdfAsync(content, extension, cancellationToken);
        return converted.IsSuccess
            ? Result.Success(converted.Value.Content)
            : Result.Failure<byte[]>(ErrorCodes.MentorCvExtractionUnavailable,
                "Chưa thể tạo bản xem trước CV. Vui lòng tải file xuống để xem.");
    }

    private static string ReadDocx(byte[] content, CancellationToken cancellationToken)
    {
        using var zip = new ZipArchive(new MemoryStream(content), ZipArchiveMode.Read);
        var entry = zip.GetEntry("word/document.xml") ?? throw new InvalidDataException();
        if (entry.Length > MaximumXmlBytes) throw new InvalidDataException();
        using var stream = entry.Open();
        using var reader = XmlReader.Create(stream, new XmlReaderSettings
        {
            DtdProcessing = DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = MaximumXmlBytes
        });
        var document = XDocument.Load(reader);
        if (document.Root?.Name != Word + "document") throw new InvalidDataException();
        var text = new StringBuilder();
        AppendDocxBlocks(document.Root, text, cancellationToken);
        return text.ToString();
    }

    /// <summary>
    /// Separates the cells of a multi-cell table row. Empty cells are kept so the reader of the stored text can tell
    /// which column a value belongs to. The character is not whitespace, so the profile parser's whitespace
    /// normalisation leaves it intact, and it is replaced by "/" inside cell text so it cannot appear by accident.
    /// </summary>
    internal const char TableCellSeparator = '|';
    private const int MaximumGridSpan = 32;
    private const int MaximumNesting = 64;
    private static readonly XNamespace Word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

    private static void AppendDocxBlocks(XElement container, StringBuilder text, CancellationToken cancellationToken, int depth = 0)
    {
        // Real documents nest only a few levels; refuse pathological nesting instead of exhausting the stack.
        if (depth > MaximumNesting) throw new InvalidDataException();
        foreach (var child in container.Elements())
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (child.Name == Word + "p") text.AppendLine(ReadParagraph(child));
            else if (child.Name == Word + "tbl")
                foreach (var row in child.Elements(Word + "tr")) AppendTableRow(row, text);
            else AppendDocxBlocks(child, text, cancellationToken, depth + 1);
            if (text.Length > MaximumTextLength) throw new InvalidDataException();
        }
    }

    // Text runs are joined so formatting does not split Vietnamese words.
    private static string ReadParagraph(XElement paragraph)
    {
        var text = new StringBuilder();
        foreach (var node in paragraph.Descendants())
        {
            if (node.Name == Word + "t") text.Append(node.Value);
            else if (node.Name == Word + "tab") text.Append('\t');
            else if (node.Name == Word + "br" || node.Name == Word + "cr") text.Append('\n');
        }
        return text.ToString();
    }

    private static void CollectParagraphs(XElement container, List<string> paragraphs, int depth = 0)
    {
        if (depth > MaximumNesting) throw new InvalidDataException();
        foreach (var child in container.Elements())
        {
            if (child.Name == Word + "p") paragraphs.Add(ReadParagraph(child));
            else CollectParagraphs(child, paragraphs, depth + 1);
        }
    }

    private static void AppendTableRow(XElement row, StringBuilder text)
    {
        var cells = new List<List<string>>();
        foreach (var cell in row.Elements(Word + "tc"))
        {
            var paragraphs = new List<string>();
            CollectParagraphs(cell, paragraphs);
            cells.Add(paragraphs);
            // A merged cell occupies several grid columns; add placeholders so later cells keep their column.
            var span = (int?)cell.Element(Word + "tcPr")?.Element(Word + "gridSpan")?.Attribute(Word + "val") ?? 1;
            for (var extra = 1; extra < Math.Min(span, MaximumGridSpan); extra++) cells.Add([]);
        }

        var values = cells.Select(paragraphs => CellText(paragraphs)).ToList();
        while (values.Count > 0 && values[^1].Length == 0) values.RemoveAt(values.Count - 1);
        if (values.Count == 0) return;
        if (values.Count == 1)
        {
            // A single value is ordinary text (a heading or a note in a layout table); keep one line per paragraph.
            foreach (var paragraph in cells[0]) text.AppendLine(paragraph);
            return;
        }
        text.AppendLine(string.Join($" {TableCellSeparator} ", values));
    }

    private static string CellText(IEnumerable<string> paragraphs) => string.Join(' ', paragraphs
        .Select(paragraph => string.Join(' ', paragraph.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries)))
        .Where(paragraph => paragraph.Length > 0)).Replace(TableCellSeparator, '/');

    private static string ReadPdf(byte[] content, CancellationToken cancellationToken)
    {
        using var document = PdfDocument.Open(content);
        if (document.IsEncrypted || document.NumberOfPages > 40) throw new InvalidDataException();
        var text = new StringBuilder();
        foreach (var page in document.GetPages())
        {
            cancellationToken.ThrowIfCancellationRequested();
            text.AppendLine(ContentOrderTextExtractor.GetText(page));
            if (text.Length > MaximumTextLength) throw new InvalidDataException();
        }
        return text.ToString();
    }

    private static Result<string> Invalid() => Result.Failure<string>(ErrorCodes.CommonValidationError,
        "Không đọc được CV. Hãy dùng PDF/DOC/DOCX hợp lệ, không đặt mật khẩu, tối đa 40 trang và 60.000 ký tự.");
}
