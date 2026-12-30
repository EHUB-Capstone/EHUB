using EHub.Contracts.Chat;
using EHub.Domain.Enums;
using EHub.Shared.Errors;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using NSubstitute;

namespace EHub.ApplicationTests.Features.Chat;

public sealed class ChatEditRevokeReactTests
{

    [Fact]
    public async Task Edit_BySender_UpdatesTextAndMarksEdited_AndPushesUpdate()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var sent = await h.SendAsTextAsync(h.Alice, "typo");

        var result = await h.Edit().HandleAsync(h.Group.Id, sent.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new EditChatMessageRequest { Text = "  fixed  " });

        result.Value!.Text.Should().Be("fixed");
        result.Value.IsEdited.Should().BeTrue();
        result.Value.EditedAt.Should().Be(ChatWriteHarness.Now);
        await h.Publisher.Received(1).PublishMessageUpdatedAsync(
            Arg.Any<IReadOnlyCollection<Guid>>(), Arg.Is<ChatMessageResponse>(m => m.Text == "fixed"), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Edit_ByAnotherMember_IsForbidden_AndTextUnchanged()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var sent = await h.SendAsTextAsync(h.Alice, "mine");

        var result = await h.Edit().HandleAsync(h.Group.Id, sent.Id, h.Bob.Id, ChatTestData.StudentRoles,
            new EditChatMessageRequest { Text = "hijacked" });

        result.Error.Code.Should().Be(ErrorCodes.CommonForbiddenError);
        (await h.Db.ChatMessages.AsNoTracking().SingleAsync(m => m.Id == sent.Id)).Text.Should().Be("mine");
    }

    [Fact]
    public async Task Edit_MessageOfAnotherGroup_IsNotFound()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var otherGroup = await ChatTestData.AddGroupAsync(h.Db, h.Class, "Other");
        await ChatTestData.AddUserMemberAsync(h.Db, otherGroup, h.Alice, ChatMemberRole.Member, ChatWriteHarness.Now);
        var sent = await h.SendAsTextAsync(h.Alice, "in team");

        var result = await h.Edit().HandleAsync(otherGroup.Id, sent.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new EditChatMessageRequest { Text = "moved" });

        result.Error.Code.Should().Be(ErrorCodes.ChatMessageNotFound, "the message id must belong to the group in the URL");
    }

    [Fact]
    public async Task Edit_RevokedStickerAndEmptyText_AreRejected()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var text = await h.SendAsTextAsync(h.Alice, "to revoke");
        await h.Revoke().HandleAsync(h.Group.Id, text.Id, h.Alice.Id, ChatTestData.StudentRoles);
        var sticker = (await h.Send().HandleAsync(h.Group.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new SendChatMessageRequest { Sticker = new ChatStickerRequest { Emoji = "👍" } })).Value!;
        var live = await h.SendAsTextAsync(h.Alice, "live");
        var edit = h.Edit();

        (await edit.HandleAsync(h.Group.Id, text.Id, h.Alice.Id, ChatTestData.StudentRoles, new EditChatMessageRequest { Text = "x" }))
            .Error.Code.Should().Be(ErrorCodes.CommonConflictError);
        (await edit.HandleAsync(h.Group.Id, sticker.Id, h.Alice.Id, ChatTestData.StudentRoles, new EditChatMessageRequest { Text = "x" }))
            .Error.Code.Should().Be(ErrorCodes.CommonConflictError);
        (await edit.HandleAsync(h.Group.Id, live.Id, h.Alice.Id, ChatTestData.StudentRoles, new EditChatMessageRequest { Text = "  " }))
            .Error.Code.Should().Be(ErrorCodes.CommonValidationError);
    }

    [Fact]
    public async Task Edit_InReadOnlyGroup_IsRejected()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var sent = await h.SendAsTextAsync(h.Alice, "before archive");
        h.Group.IsReadOnly = true;
        await h.Db.SaveChangesAsync();

        var result = await h.Edit().HandleAsync(h.Group.Id, sent.Id, h.Alice.Id, ChatTestData.StudentRoles,
            new EditChatMessageRequest { Text = "after archive" });

        result.Error.Code.Should().Be(ErrorCodes.ClassArchived);
    }

    [Fact]
    public async Task Revoke_HidesContentButKeepsAuditCopy_AndIsIdempotent()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var sent = await h.SendAsTextAsync(h.Alice, "oops secret");
        h.Publisher.ClearReceivedCalls();

        var first = await h.Revoke().HandleAsync(h.Group.Id, sent.Id, h.Alice.Id, ChatTestData.StudentRoles);
        var again = await h.Revoke().HandleAsync(h.Group.Id, sent.Id, h.Alice.Id, ChatTestData.StudentRoles);

        first.Value!.IsRevoked.Should().BeTrue();
        first.Value.Text.Should().BeNull();
        again.IsSuccess.Should().BeTrue();
        (await h.Db.ChatMessages.AsNoTracking().SingleAsync(m => m.Id == sent.Id))
            .Text.Should().Be("oops secret", "the original stays in the database for moderation");
        await h.Publisher.Received(1).PublishMessageUpdatedAsync(
            Arg.Any<IReadOnlyCollection<Guid>>(), Arg.Any<ChatMessageResponse>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Revoke_ByAnotherMember_IsForbidden()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var sent = await h.SendAsTextAsync(h.Alice, "mine");

        var result = await h.Revoke().HandleAsync(h.Group.Id, sent.Id, h.Bob.Id, ChatTestData.StudentRoles);

        result.Error.Code.Should().Be(ErrorCodes.CommonForbiddenError);
    }

    [Fact]
    public async Task React_TogglesPerUserAndEmoji_ManyUsersCanReactToOneMessage()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var sent = await h.SendAsTextAsync(h.Alice, "great");
        var react = h.React();

        var aliceAdds = await react.HandleAsync(h.Group.Id, sent.Id, h.Alice.Id, ChatTestData.StudentRoles, new ReactChatMessageRequest { Emoji = "👍" });
        var bobAdds = await react.HandleAsync(h.Group.Id, sent.Id, h.Bob.Id, ChatTestData.StudentRoles, new ReactChatMessageRequest { Emoji = "👍" });
        var aliceOtherEmoji = await react.HandleAsync(h.Group.Id, sent.Id, h.Alice.Id, ChatTestData.StudentRoles, new ReactChatMessageRequest { Emoji = "❤️" });
        var aliceRemoves = await react.HandleAsync(h.Group.Id, sent.Id, h.Alice.Id, ChatTestData.StudentRoles, new ReactChatMessageRequest { Emoji = "👍" });

        aliceAdds.Value!.Reactions.Should().ContainSingle();
        bobAdds.Value!.Reactions.Should().HaveCount(2);
        aliceOtherEmoji.Value!.Reactions.Should().HaveCount(3);
        aliceRemoves.Value!.Reactions.Should().HaveCount(2)
            .And.NotContain(r => r.UserId == h.Alice.Id && r.Emoji == "👍");
        aliceRemoves.Value.Reactions.Single(r => r.UserId == h.Bob.Id).UserName.Should().Be("Bob");
    }

    [Theory]
    [InlineData("🤡")]
    [InlineData("hello")]
    [InlineData("")]
    [InlineData(null)]
    public async Task React_RejectsEmojiOutsideTheAllowedSet(string? emoji)
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var sent = await h.SendAsTextAsync(h.Alice, "x");

        var result = await h.React().HandleAsync(h.Group.Id, sent.Id, h.Bob.Id, ChatTestData.StudentRoles,
            new ReactChatMessageRequest { Emoji = emoji });

        result.Error.Code.Should().Be(ErrorCodes.CommonValidationError);
    }

    [Fact]
    public async Task React_ToRevokedMessage_OrAsNonMember_IsRejected()
    {
        await using var h = await ChatWriteHarness.CreateAsync();
        var sent = await h.SendAsTextAsync(h.Alice, "x");
        var live = await h.SendAsTextAsync(h.Alice, "y");
        await h.Revoke().HandleAsync(h.Group.Id, sent.Id, h.Alice.Id, ChatTestData.StudentRoles);

        var onRevoked = await h.React().HandleAsync(h.Group.Id, sent.Id, h.Bob.Id, ChatTestData.StudentRoles, new ReactChatMessageRequest { Emoji = "👍" });
        var asOutsider = await h.React().HandleAsync(h.Group.Id, live.Id, h.Outsider.Id, ChatTestData.StudentRoles, new ReactChatMessageRequest { Emoji = "👍" });

        onRevoked.Error.Code.Should().Be(ErrorCodes.CommonConflictError);
        asOutsider.Error.Code.Should().Be(ErrorCodes.ClassAccessDenied);
    }

    [Fact]
    public async Task UnreadCountOfOthers_IncreasesForNewMessages_ButNotForTheSender()
    {
        // End to end with the phase 1 read side: a sent message must show up as unread for the other member.
        await using var h = await ChatWriteHarness.CreateAsync();
        // SaveChanges stamps CreatedAt with the real clock, so LastMessageAt must come from the real clock too,
        // exactly as in production where IDateTimeProvider is DateTime.UtcNow.
        h.Clock.UtcNow.Returns(_ => DateTime.UtcNow);
        await h.SendAsTextAsync(h.Alice, "hi Bob");
        var groups = new EHub.Application.Features.Chat.GetMyChatGroups.GetMyChatGroupsQueryHandler(h.Db);

        var forBob = await groups.HandleAsync(h.Bob.Id, ChatTestData.StudentRoles);
        var forAlice = await groups.HandleAsync(h.Alice.Id, ChatTestData.StudentRoles);

        forBob.Value!.Single().UnreadCount.Should().Be(1);
        forBob.Value.Single().LastMessage!.Text.Should().Be("hi Bob");
        forAlice.Value!.Single().UnreadCount.Should().Be(0);
    }
}
