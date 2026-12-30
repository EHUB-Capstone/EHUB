using EHub.Application.Common.Interfaces.Services;
using EHub.Application.Features.Chat;
using EHub.Application.Features.Chat.EditChatMessage;
using EHub.Application.Features.Chat.ReactChatMessage;
using EHub.Application.Features.Chat.RevokeChatMessage;
using EHub.Application.Features.Chat.SendChatMessage;
using EHub.Contracts.Chat;
using EHub.Domain.Entities;
using EHub.Infrastructure.Persistence;
using Microsoft.Extensions.Logging.Abstractions;
using NSubstitute;

namespace EHub.ApplicationTests.Features.Chat;

/// <summary>One class + group with a lecturer, two students (keyed by StudentId) and an outsider.</summary>
internal sealed class ChatWriteHarness : IAsyncDisposable
{
    public static readonly DateTime Now = new(2026, 12, 9, 10, 0, 0, DateTimeKind.Utc);

    public AppDbContext Db { get; } = ChatTestData.NewContext();
    public IChatRealtimePublisher Publisher { get; } = Substitute.For<IChatRealtimePublisher>();
    public IDateTimeProvider Clock { get; } = Substitute.For<IDateTimeProvider>();
    public Class Class { get; private set; } = null!;
    public ChatGroup Group { get; private set; } = null!;
    public User Lecturer { get; private set; } = null!;
    public User Alice { get; private set; } = null!;
    public User Bob { get; private set; } = null!;
    public User Outsider { get; private set; } = null!;
    public ChatGroupMember AliceMember { get; private set; } = null!;

    public static async Task<ChatWriteHarness> CreateAsync(bool readOnly = false)
    {
        var harness = new ChatWriteHarness();
        harness.Clock.UtcNow.Returns(Now);
        var db = harness.Db;
        harness.Lecturer = await ChatTestData.AddUserAsync(db, "Lecturer");
        harness.Class = await ChatTestData.AddClassAsync(db, "EXE101", harness.Lecturer.Id);
        harness.Group = await ChatTestData.AddGroupAsync(db, harness.Class, "Team", readOnly: readOnly);
        (harness.Alice, harness.AliceMember) = await ChatTestData.AddStudentMemberAsync(db, harness.Group, "Alice", Now.AddDays(-5));
        (harness.Bob, _) = await ChatTestData.AddStudentMemberAsync(db, harness.Group, "Bob", Now.AddDays(-5));
        harness.Outsider = await ChatTestData.AddUserAsync(db, "Outsider");
        return harness;
    }

    private ChatBroadcaster Broadcaster => new(Db, Publisher, NullLogger<ChatBroadcaster>.Instance);
    private ChatWriterResolver Writers => new(Db);
    private ChatMentionResolver Mentions => new(Db);

    public SendChatMessageCommandHandler Send() =>
        new(Db, Writers, Mentions, Broadcaster, Clock, new SendChatMessageRequestValidator());

    public EditChatMessageCommandHandler Edit() =>
        new(Db, Writers, Mentions, Broadcaster, Clock, new EditChatMessageRequestValidator());

    public RevokeChatMessageCommandHandler Revoke() => new(Db, Writers, Broadcaster, Clock);

    public ReactChatMessageCommandHandler React() =>
        new(Db, Writers, Broadcaster, new ReactChatMessageRequestValidator());

    public string OwnUploadUrl(string file = "abc.png") =>
        $"https://res.cloudinary.com/demo/image/upload/v1/ehub/chat/{Group.Id:N}/{file}";

    public async Task<ChatMessageResponse> SendAsTextAsync(User sender, string text)
    {
        var result = await Send().HandleAsync(Group.Id, sender.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Text = text });
        return result.Value!;
    }

    public ValueTask DisposeAsync() => Db.DisposeAsync();
}
