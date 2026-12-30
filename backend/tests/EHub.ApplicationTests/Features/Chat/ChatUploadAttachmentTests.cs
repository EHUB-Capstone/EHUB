using System.IO.Compression;
using System.Text;
using EHub.Application.Common.Interfaces.Storage;
using EHub.Application.Features.Chat;
using EHub.Application.Features.Chat.UploadChatAttachment;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using FluentAssertions;
using NSubstitute;

namespace EHub.ApplicationTests.Features.Chat;

public sealed class ChatUploadAttachmentTests
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0];
    private static readonly byte[] Pdf = Encoding.ASCII.GetBytes("%PDF-1.4\n%fake body");

    private static byte[] Zip(string entryName)
    {
        using var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            var entry = zip.CreateEntry(entryName);
            using var writer = new StreamWriter(entry.Open());
            writer.Write("<x/>");
        }

        return stream.ToArray();
    }

    private static (UploadChatAttachmentCommandHandler Handler, IChatFileStorageService Storage) Create(ChatWriteHarness h)
    {
        var storage = Substitute.For<IChatFileStorageService>();
        storage.UploadAsync(default!, default!, default, default, default)
            .ReturnsForAnyArgs(call => Task.FromResult(Result.Success(new ChatFileUploadResult(
                $"https://res.cloudinary.com/demo/raw/upload/ehub/chat/{call.ArgAt<Guid>(3):N}/stored"))));
        return (new UploadChatAttachmentCommandHandler(new ChatWriterResolver(h.Db), storage), storage);
    }

    private static Task<Result<EHub.Contracts.Chat.ChatAttachmentResponse>> Upload(
        UploadChatAttachmentCommandHandler handler, ChatWriteHarness h, Guid userId, string name, byte[] bytes,
        long? declaredLength = null) =>
        handler.HandleAsync(h.Group.Id, userId, ChatTestData.StudentRoles, new MemoryStream(bytes), name,
            declaredLength ?? bytes.Length);

    [Fact]
    public async Task Png_IsStoredAsImage_AndTheReturnedUrlIsAcceptedBySend()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var (handler, storage) = Create(h);

        var result = await Upload(handler, h, h.Alice.Id, "photo.PNG", Png);

        result.IsSuccess.Should().BeTrue();
        result.Value!.FileType.Should().Be("image");
        result.Value.Name.Should().Be("photo.PNG");
        await storage.Received(1).UploadAsync(Arg.Any<Stream>(), "photo.PNG", true, h.Group.Id, Arg.Any<CancellationToken>());
        ChatMessageRules.IsOwnUpload(result.Value.Url, h.Group.Id).Should().BeTrue();
    }

    [Theory]
    [InlineData("report.pdf", "pdf")]
    [InlineData("notes.txt", "txt")]
    [InlineData("doc.docx", "docx")]
    [InlineData("slides.pptx", "pptx")]
    [InlineData("sheet.xlsx", "xlsx")]
    public async Task Documents_AreStoredAsFiles(string name, string kind)
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var (handler, _) = Create(h);
        var bytes = kind switch
        {
            "pdf" => Pdf,
            "txt" => Encoding.UTF8.GetBytes("xin chào"),
            "docx" => Zip("word/document.xml"),
            "pptx" => Zip("ppt/presentation.xml"),
            _ => Zip("xl/workbook.xml")
        };

        var result = await Upload(handler, h, h.Alice.Id, name, bytes);

        result.IsSuccess.Should().BeTrue();
        result.Value!.FileType.Should().Be("file");
    }

    [Fact]
    public async Task NonMember_IsDenied_AndStorageIsNeverCalled()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var (handler, storage) = Create(h);

        var result = await Upload(handler, h, h.Outsider.Id, "photo.png", Png);

        result.Error.Code.Should().Be(ErrorCodes.ClassAccessDenied);
        await storage.DidNotReceiveWithAnyArgs().UploadAsync(default!, default!, default, default, default);
    }

    [Theory]
    [InlineData("tool.exe")]
    [InlineData("page.html")]
    [InlineData("vector.svg")]
    [InlineData("archive.zip")]
    [InlineData("legacy.doc")]
    [InlineData("noextension")]
    [InlineData("")]
    public async Task DisallowedExtensions_AreRejected(string name)
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var (handler, storage) = Create(h);

        var result = await Upload(handler, h, h.Alice.Id, name, Png);

        result.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
        await storage.DidNotReceiveWithAnyArgs().UploadAsync(default!, default!, default, default, default);
    }

    [Fact]
    public async Task ContentThatDoesNotMatchTheExtension_IsRejected()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var (handler, storage) = Create(h);
        var exe = Encoding.ASCII.GetBytes("MZ\u0090\u0000 not an image");

        foreach (var (name, bytes) in new[]
                 {
                     ("photo.png", exe), ("photo.jpg", Pdf), ("doc.pdf", Png), ("doc.docx", Zip("not-word.xml")),
                     ("doc.docx", Pdf), ("notes.txt", new byte[] { 0x41, 0x00, 0x42 }), ("notes.txt", new byte[] { 0xFF, 0xFE, 0xC3, 0x28 })
                 })
        {
            (await Upload(handler, h, h.Alice.Id, name, bytes)).Error.Code
                .Should().Be(ErrorCodes.CommonValidationError, name);
        }

        await storage.DidNotReceiveWithAnyArgs().UploadAsync(default!, default!, default, default, default);
    }

    [Fact]
    public async Task Size_IsEnforcedOnTheRealStream_NotTheDeclaredLength()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var (handler, _) = Create(h);
        var big = new byte[(int)ChatFileTypes.MaxFileSizeBytes + 1];
        Array.Copy(Png, big, Png.Length);

        var declaredHuge = await Upload(handler, h, h.Alice.Id, "big.png", Png, declaredLength: ChatFileTypes.MaxFileSizeBytes + 1);
        var liedAbout = await Upload(handler, h, h.Alice.Id, "big.png", big, declaredLength: 1024);
        var empty = await Upload(handler, h, h.Alice.Id, "empty.png", [], declaredLength: 0);

        declaredHuge.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
        liedAbout.Error.Code.Should().Be(ErrorCodes.CommonValidationError, "the stream is counted, not the header");
        empty.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
    }

    [Fact]
    public async Task FileName_IsStrippedOfPathsAndControlCharacters()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var (handler, storage) = Create(h);

        var result = await Upload(handler, h, h.Alice.Id, "..\\..\\etc/pass\twd\n.png", Png);

        result.IsSuccess.Should().BeTrue();
        result.Value!.Name.Should().Be("passwd.png");
        await storage.Received(1).UploadAsync(Arg.Any<Stream>(), "passwd.png", true, h.Group.Id, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task ReadOnlyGroup_RejectsUpload()
    {
        await using var h = await ChatWriteHarness.CreateAsync(readOnly: true);
        var (handler, _) = Create(h);

        var result = await Upload(handler, h, h.Alice.Id, "photo.png", Png);

        result.Error.Code.Should().Be(ErrorCodes.ClassArchived);
    }
}
