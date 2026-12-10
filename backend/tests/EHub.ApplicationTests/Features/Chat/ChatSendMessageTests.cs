using EHub.Contracts.Chat;
using EHub.Domain.Enums;
using EHub.Shared.Errors;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using NSubstitute;

namespace EHub.ApplicationTests.Features.Chat;

public sealed class ChatSendMessageTests
{
    [Fact]
    public async Task Text_IsPersistedWithServerIdentity_UpdatesGroupActivity_AndPushesToMembersAndLecturer()
    {
        await using var h = await ChatWriteHarness.CreateAsync();

        var result = await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Text = "  hello team  " });

        result.IsSuccess.Should().BeTrue();
        var message = result.Value!;
        message.Text.Should().Be("hello team");
        message.MessageType.Should().Be("Text");
        message.SenderId.Should().Be(h.Alice.Id);
        message.SenderName.Should().Be("Alice", "the name comes from the server, never from the client");
        message.SenderRole.Should().Be("STUDENT");
        (await h.Db.ChatGroups.AsNoTracking().SingleAsync(group => group.Id == h.Group.Id))
            .LastMessageAt.Should().Be(ChatWriteHarness.Now);
        await h.Publisher.Received(1).PublishMessageCreatedAsync(
            Arg.Is<IReadOnlyCollection<Guid>>(ids =>
                ids.Count == 3 && ids.Contains(h.Alice.Id) && ids.Contains(h.Bob.Id) && ids.Contains(h.Lecturer.Id) &&
                !ids.Contains(h.Outsider.Id)),
            Arg.Is<ChatMessageResponse>(sent => sent.Id == message.Id),
            Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task NonMember_IsDenied_NothingSavedOrPushed()
    {
        await using var h = await ChatWriteHarness.CreateAsync();

        var result = await h.Send().HandleAsync(h.Group.Id, h.Outsider.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Text = "let me in" });

        result.Error.Code.Should().Be(ErrorCodes.ClassAccessDenied);
        (await h.Db.ChatMessages.CountAsync()).Should().Be(0);
        await h.Publisher.DidNotReceiveWithAnyArgs().PublishMessageCreatedAsync(default!, default!, default);
    }

    [Fact]
    public async Task Admin_WhoIsNotAMember_CannotWrite()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var admin = await ChatTestData.AddUserAsync(db: h.Db, name: "Admin");

        var result = await h.Send().HandleAsync(h.Group.Id, admin.Id, ChatTestData.AdminRoles,
            new SendChatMessageRequest { Text = "admin note" });

        result.Error.Code.Should().Be(ErrorCodes.ClassAccessDenied);
    }

    [Fact]
    public async Task ReadOnlyGroup_RejectsWriting()
    {
        await using var h = await ChatWriteHarness.CreateAsync(readOnly: true);

        var result = await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Text = "archived" });

        result.Error.Code.Should().Be(ErrorCodes.ClassArchived);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("   ")]
    public async Task EmptyMessage_IsRejected(string? text)
    {
        await using var h = await ChatWriteHarness.CreateAsync();

        var result = await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Text = text });

        result.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
    }

    [Fact]
    public async Task TextOver2000Chars_IsRejected()
    {
        await using var h = await ChatWriteHarness.CreateAsync();

        var result = await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Text = new string('a', 2001) });

        result.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
    }

    [Theory]
    [InlineData("👍")]
    [InlineData("❤️")]
    [InlineData("✌️")]
    [InlineData("👍🏽")]
    [InlineData("👨‍👩‍👧")]
    public async Task Sticker_AcceptsASingleEmoji_StoredAsStickerWithoutText(string emoji)
    {
        await using var h = await ChatWriteHarness.CreateAsync();

        var result = await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Sticker = new ChatStickerRequest { Emoji = emoji } });

        result.IsSuccess.Should().BeTrue();
        result.Value!.MessageType.Should().Be("Sticker");
        result.Value.Sticker!.Emoji.Should().Be(emoji);
        result.Value.Text.Should().BeNull();
    }

    [Theory]
    [InlineData("a")]
    [InlineData("1")]
    [InlineData("hi")]
    [InlineData("👍👍")]
    [InlineData("👍 ")]
    [InlineData("<script>")]
    [InlineData("")]
    public async Task Sticker_RejectsAnythingThatIsNotOneEmoji(string emoji)
    {
        await using var h = await ChatWriteHarness.CreateAsync();

        var result = await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Sticker = new ChatStickerRequest { Emoji = emoji } });

        result.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
    }

    [Fact]
    public async Task Sticker_CannotBeCombinedWithText()
    {
        await using var h = await ChatWriteHarness.CreateAsync();

        var result = await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Text = "hi", Sticker = new ChatStickerRequest { Emoji = "👍" } });

        result.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
    }

    [Fact]
    public async Task Attachment_MustBeAnUploadOfThisGroup()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var handler = h.Send();

        foreach (var url in new[]
                 {
                     "https://evil.example.com/ehub/chat/" + h.Group.Id.ToString("N") + "/a.png",
                     "javascript:alert(1)",
                     "http://res.cloudinary.com/demo/image/upload/ehub/chat/" + h.Group.Id.ToString("N") + "/a.png",
                     $"https://res.cloudinary.com/demo/image/upload/ehub/chat/{Guid.NewGuid():N}/a.png",
                     "https://res.cloudinary.com/demo/image/upload/avatar.png"
                 })
        {
            var result = await handler.HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles,
                new SendChatMessageRequest
                {
                    Attachment = new ChatAttachmentRequest { Url = url, Name = "a.png", FileType = "image" }
                });
            result.Error.Code.Should().Be(ErrorCodes.CommonValidationError, url);
        }

        (await h.Db.ChatMessages.CountAsync()).Should().Be(0);
    }

    [Fact]
    public async Task Attachment_AloneIsImageOrFile_WithTextIsMixed()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var handler = h.Send();

        var image = await handler.HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles, new SendChatMessageRequest
        {
            Attachment = new ChatAttachmentRequest { Url = h.OwnUploadUrl(), Name = "a.png", FileType = "image" }
        });
        var file = await handler.HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles, new SendChatMessageRequest
        {
            Attachment = new ChatAttachmentRequest { Url = h.OwnUploadUrl("r.pdf"), Name = "r.pdf", FileType = "file" }
        });
        var mixed = await handler.HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles, new SendChatMessageRequest
        {
            Text = "see this",
            Attachment = new ChatAttachmentRequest { Url = h.OwnUploadUrl(), Name = "a.png", FileType = "image" }
        });

        image.Value!.MessageType.Should().Be("Image");
        image.Value.Attachment!.Name.Should().Be("a.png");
        file.Value!.MessageType.Should().Be("File");
        mixed.Value!.MessageType.Should().Be("Mixed");
        mixed.Value.Text.Should().Be("see this");
    }

    [Fact]
    public async Task Mentions_KeepOnlyGroupMembers_WithServerNames()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var bobMember = h.Db.ChatGroupMembers.Single(member => member.Student!.UserId == h.Bob.Id);
        bobMember.Nickname = "Bobby";
        await h.Db.SaveChangesAsync();

        var result = await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles, new SendChatMessageRequest
        {
            Text = "@x @y",
            Mentions =
            [
                new ChatMentionRequest { MemberId = bobMember.Id, Name = "FORGED NAME" },
                new ChatMentionRequest { MemberId = Guid.NewGuid(), Name = "Not a member of this group" },
                new ChatMentionRequest { MemberId = bobMember.Id, Name = "duplicate" },
                new ChatMentionRequest { MemberId = null, Name = "everyone" }
            ]
        });

        result.Value!.Mentions.Should().ContainSingle()
            .Which.Should().BeEquivalentTo(new { MemberId = (Guid?)bobMember.Id, Name = "Bobby" });
    }

    [Fact]
    public async Task Message_CarriesSenderMemberIdAndNickname()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        h.AliceMember.Nickname = "Ali";
        await h.Db.SaveChangesAsync();

        var result = await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Text = "hello" });

        result.Value!.SenderMemberId.Should().Be(h.AliceMember.Id);
        result.Value.SenderNickname.Should().Be("Ali");
    }

    [Fact]
    public async Task MoreThan20Mentions_IsRejected()
    {
        await using var h = await ChatWriteHarness.CreateAsync();

        var result = await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles, new SendChatMessageRequest
        {
            Text = "spam",
            Mentions = Enumerable.Range(0, 21).Select(_ => new ChatMentionRequest { MemberId = Guid.NewGuid() }).ToList()
        });

        result.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
    }

    [Fact]
    public async Task PushFailure_DoesNotFailTheSavedMessage()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        h.Publisher.PublishMessageCreatedAsync(default!, default!, default)
            .ReturnsForAnyArgs(Task.FromException(new InvalidOperationException("hub down")));

        var result = await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Text = "still saved" });

        result.IsSuccess.Should().BeTrue();
        (await h.Db.ChatMessages.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task LecturerMember_GetsLecturerRole()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        await ChatTestData.AddUserMemberAsync(h.Db, h.Group, h.Lecturer, ChatMemberRole.Lecturer, ChatWriteHarness.Now);

        var asLecturer = await h.Send().HandleAsync(h.Group.Id, h.Lecturer.Id, ChatTestData.LecturerRoles,
            new SendChatMessageRequest { Text = "welcome" });

        asLecturer.Value!.SenderRole.Should().Be("LECTURER");
    }
}
