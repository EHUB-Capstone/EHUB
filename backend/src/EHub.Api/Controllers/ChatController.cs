using EHub.Application.Common.Interfaces.Identity;
using EHub.Api.Extensions;
using EHub.Api.Models.Common;
using EHub.Application.Features.Chat.EditChatMessage;
using EHub.Application.Features.Chat.GetChatMembers;
using EHub.Application.Features.Chat.GetChatMessages;
using EHub.Application.Features.Chat.GetMyChatGroups;
using EHub.Application.Features.Chat.MarkChatRead;
using EHub.Application.Features.Chat.ReactChatMessage;
using EHub.Application.Features.Chat.RevokeChatMessage;
using EHub.Application.Features.Chat.SendChatMessage;
using EHub.Application.Features.Chat.UploadChatAttachment;
using EHub.Application.Features.Chat.UpdateChatNickname;
using EHub.Contracts.Chat;
using EHub.Contracts.Common;
using EHub.Shared.Constants;
using EHub.Shared.Errors;
using EHub.Shared.Results;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace EHub.Api.Controllers;

[ApiController]
[Route("api/chat")]
[Authorize(Policy = SystemPolicies.AuthenticatedOnly)]
public sealed class ChatController(ICurrentUserService currentUser) : ControllerBase
{
    private Guid UserId => currentUser.UserId ?? Guid.Empty;

    [HttpGet("groups")]
    public async Task<IActionResult> GetMyChatGroups(
        [FromServices] IGetMyChatGroupsQueryHandler handler,
        CancellationToken cancellationToken)
    {
        var result = await handler.HandleAsync(UserId, currentUser.Roles, cancellationToken);
        return ToResponse(result, "Chat groups retrieved successfully.");
    }

    [HttpGet("groups/{chatGroupId:guid}/members")]
    public async Task<IActionResult> GetChatGroupMembers(
        Guid chatGroupId,
        [FromServices] IGetChatMembersQueryHandler handler,
        CancellationToken cancellationToken)
    {
        var result = await handler.HandleAsync(chatGroupId, UserId, currentUser.Roles, cancellationToken);
        return ToResponse(result, "Chat members retrieved successfully.");
    }

    /// <summary>Returns the newest <c>limit</c> messages, or the page older than <c>before</c> (UTC).</summary>
    [HttpGet("groups/{chatGroupId:guid}/messages")]
    public async Task<IActionResult> GetChatGroupMessages(
        Guid chatGroupId,
        [FromQuery] DateTime? before,
        [FromQuery] int? limit,
        [FromServices] IGetChatMessagesQueryHandler handler,
        CancellationToken cancellationToken)
    {
        var result = await handler.HandleAsync(
            chatGroupId, UserId, currentUser.Roles, before, limit, cancellationToken);
        return ToResponse(result, "Chat messages retrieved successfully.");
    }

    [HttpPatch("groups/{chatGroupId:guid}/nickname")]
    public async Task<IActionResult> UpdateMemberNickname(
        Guid chatGroupId,
        [FromBody] UpdateChatNicknameRequest request,
        [FromServices] IUpdateChatNicknameCommandHandler handler,
        CancellationToken cancellationToken)
    {
        var result = await handler.HandleAsync(chatGroupId, UserId, request, cancellationToken);
        return ToResponse(result, "Nickname updated successfully.");
    }

    [HttpPost("groups/{chatGroupId:guid}/read")]
    public async Task<IActionResult> MarkRead(
        Guid chatGroupId,
        [FromBody] MarkChatReadRequest request,
        [FromServices] IMarkChatReadCommandHandler handler,
        CancellationToken cancellationToken)
    {
        var result = await handler.HandleAsync(
            chatGroupId, UserId, currentUser.Roles, request ?? new MarkChatReadRequest(), cancellationToken);
        return ToResponse(result, "Chat group marked as read.");
    }

    [HttpPost("groups/{chatGroupId:guid}/messages")]
    [EnableRateLimiting(ChatRateLimitPolicies.Send)]
    public async Task<IActionResult> SendMessage(
        Guid chatGroupId,
        [FromBody] SendChatMessageRequest request,
        [FromServices] ISendChatMessageCommandHandler handler,
        CancellationToken cancellationToken)
    {
        var result = await handler.HandleAsync(chatGroupId, UserId, currentUser.Roles, request, cancellationToken);
        return ToResponse(result, "Message sent successfully.", StatusCodes.Status201Created);
    }

    [HttpPatch("groups/{chatGroupId:guid}/messages/{messageId:guid}")]
    [EnableRateLimiting(ChatRateLimitPolicies.Send)]
    public async Task<IActionResult> EditMessage(
        Guid chatGroupId,
        Guid messageId,
        [FromBody] EditChatMessageRequest request,
        [FromServices] IEditChatMessageCommandHandler handler,
        CancellationToken cancellationToken)
    {
        var result = await handler.HandleAsync(
            chatGroupId, messageId, UserId, currentUser.Roles, request, cancellationToken);
        return ToResponse(result, "Message updated successfully.");
    }

    [HttpPost("groups/{chatGroupId:guid}/messages/{messageId:guid}/revoke")]
    [EnableRateLimiting(ChatRateLimitPolicies.Send)]
    public async Task<IActionResult> RevokeMessage(
        Guid chatGroupId,
        Guid messageId,
        [FromServices] IRevokeChatMessageCommandHandler handler,
        CancellationToken cancellationToken)
    {
        var result = await handler.HandleAsync(chatGroupId, messageId, UserId, currentUser.Roles, cancellationToken);
        return ToResponse(result, "Message revoked successfully.");
    }

    [HttpPost("groups/{chatGroupId:guid}/messages/{messageId:guid}/reactions")]
    [EnableRateLimiting(ChatRateLimitPolicies.Send)]
    public async Task<IActionResult> ReactToMessage(
        Guid chatGroupId,
        Guid messageId,
        [FromBody] ReactChatMessageRequest request,
        [FromServices] IReactChatMessageCommandHandler handler,
        CancellationToken cancellationToken)
    {
        var result = await handler.HandleAsync(
            chatGroupId, messageId, UserId, currentUser.Roles, request, cancellationToken);
        return ToResponse(result, "Reaction updated successfully.");
    }

    [HttpPost("groups/{chatGroupId:guid}/attachments")]
    [EnableRateLimiting(ChatRateLimitPolicies.Upload)]
    [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> UploadAttachment(
        Guid chatGroupId,
        [FromForm] FileUploadForm request,
        [FromServices] IUploadChatAttachmentCommandHandler handler,
        CancellationToken cancellationToken)
    {
        if (request.File is null)
        {
            return BadRequest(ApiResponse<object>.FailureResponse("A file is required.", ErrorCodes.CommonValidationError));
        }

        await using var stream = request.File.OpenReadStream();
        var result = await handler.HandleAsync(
            chatGroupId, UserId, currentUser.Roles, stream, request.File.FileName, request.File.Length, cancellationToken);
        return ToResponse(result, "Attachment uploaded successfully.");
    }

    private IActionResult ToResponse<T>(Result<T> result, string message, int successStatus = StatusCodes.Status200OK)
    {
        if (result.IsSuccess)
        {
            return StatusCode(successStatus, ApiResponse<T>.SuccessResponse(result.Value!, message));
        }

        var response = ApiResponse<object>.FailureResponse(result.Error.Message, result.Error.Code);
        return result.Error.Code switch
        {
            ErrorCodes.CommonUnauthorizedError => Unauthorized(response),
            ErrorCodes.ClassAccessDenied => StatusCode(StatusCodes.Status403Forbidden, response),
            ErrorCodes.CommonForbiddenError => StatusCode(StatusCodes.Status403Forbidden, response),
            ErrorCodes.ClassNotFound or ErrorCodes.ChatMessageNotFound => NotFound(response),
            ErrorCodes.ClassArchived or ErrorCodes.CommonConflictError => Conflict(response),
            _ => BadRequest(response)
        };
    }
}
